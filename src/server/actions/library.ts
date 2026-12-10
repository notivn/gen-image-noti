"use server"
// Thư viện actions: thin wrappers - requireUserForAction -> zod (src/lib/schemas/library.ts) -> service -> revalidate.
// Retry / cancel are delegated to the generation package (src/server/generation/batch-control.ts) after the library
// checked that the actor may manage the batch / items. Logo versions: src/server/services/output-versions.ts.
import { revalidatePath } from "next/cache"

import { fail, ok, type ActionResult } from "@/lib/action-result"
import { library as t } from "@/lib/i18n/vi/library"
import {
  batchIdSchema,
  batchIdsSchema,
  itemIdsSchema,
  LIBRARY_PAGE_SIZE,
  loadMoreSchema,
  selectVersionSchema,
} from "@/lib/schemas/library"
import { toUserMessage } from "@/server/auth/errors"
import { requireUserForAction } from "@/server/auth/session"
import { cancelBatch, retryItems } from "@/server/generation/batch-control"
import {
  deleteBatch,
  deleteBatches,
  deleteItems,
  failedItemIds,
  LibraryError,
  listBatchPage,
  requireManagedBatch,
  requireManagedItems,
  TERMINAL_BATCH_STATUSES,
  type BatchPage,
} from "@/server/services/library"
import { removeLogo, selectVersion } from "@/server/services/output-versions"
import type { BatchStatus } from "@/server/db/enums"

function failFrom(e: unknown, context: string): ActionResult<never> {
  if (e instanceof LibraryError) return fail(e.message)
  return fail(toUserMessage(e, context))
}

function invalid(error: { issues: { message: string }[] }) {
  return fail(error.issues[0]?.message ?? t.errors.notFound)
}

/** Library list + overview + the batch pages (every batch page when the ids are not at hand). */
function revalidateBatches(batchIds: string[]) {
  revalidatePath("/library")
  revalidatePath("/")
  if (batchIds.length === 0) revalidatePath("/library/[batchId]", "page")
  for (const id of batchIds) revalidatePath(`/library/${id}`)
}

/** "Xem thêm" on /library. */
export async function loadMoreBatchesAction(
  input: unknown
): Promise<ActionResult<BatchPage>> {
  try {
    const s = await requireUserForAction()
    const parsed = loadMoreSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    const page = await listBatchPage(s.user, {
      filters: parsed.data.filters,
      cursor: parsed.data.cursor,
      limit: LIBRARY_PAGE_SIZE,
    })
    return ok(page)
  } catch (e) {
    return failFrom(e, "library.loadMore")
  }
}

/** Retry some failed items (per-item "Thử lại"). */
export async function retryItemsAction(
  input: unknown
): Promise<ActionResult<{ retried: number }>> {
  try {
    const s = await requireUserForAction()
    const parsed = itemIdsSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    const items = await requireManagedItems(s.user, parsed.data.itemIds)
    const failed = items.filter((i) => i.status === "failed")
    if (failed.length === 0) return fail(t.errors.noFailed)
    await retryItems(
      failed.map((i) => i.id),
      s.user
    )
    revalidateBatches([...new Set(failed.map((i) => i.batchId))])
    return ok({ retried: failed.length }, t.toast.retried(failed.length))
  } catch (e) {
    return failFrom(e, "library.retryItems")
  }
}

/** "Thử lại N ảnh lỗi" of a batch. */
export async function retryFailedAction(
  input: unknown
): Promise<ActionResult<{ retried: number }>> {
  try {
    const s = await requireUserForAction()
    const parsed = batchIdSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    const ids = await failedItemIds(s.user, parsed.data.batchId)
    if (ids.length === 0) return fail(t.errors.noFailed)
    await retryItems(ids, s.user)
    revalidateBatches([parsed.data.batchId])
    return ok({ retried: ids.length }, t.toast.retried(ids.length))
  } catch (e) {
    return failFrom(e, "library.retryFailed")
  }
}

export async function cancelBatchAction(input: unknown): Promise<ActionResult> {
  try {
    const s = await requireUserForAction()
    const parsed = batchIdSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    const batch = await requireManagedBatch(s.user, parsed.data.batchId)
    if (TERMINAL_BATCH_STATUSES.includes(batch.status as BatchStatus))
      return fail(t.errors.notRunning)
    await cancelBatch(batch.id, s.user)
    revalidateBatches([batch.id])
    return ok(undefined, t.toast.cancelled)
  } catch (e) {
    return failFrom(e, "library.cancel")
  }
}

/** Soft delete a batch (a running batch is cancelled first). */
export async function deleteBatchAction(input: unknown): Promise<ActionResult> {
  try {
    const s = await requireUserForAction()
    const parsed = batchIdSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    const batch = await requireManagedBatch(s.user, parsed.data.batchId)
    if (!TERMINAL_BATCH_STATUSES.includes(batch.status as BatchStatus))
      await cancelBatch(batch.id, s.user)
    await deleteBatch(s.user, batch.id)
    revalidateBatches([batch.id])
    return ok(undefined, t.toast.batchDeleted)
  } catch (e) {
    return failFrom(e, "library.deleteBatch")
  }
}

/**
 * Bulk delete from the /library selection. All-or-nothing: if any batch is not manageable by the actor (or gone),
 * nothing is deleted (one transaction, see deleteBatches). Running batches are cancelled first, in the same transaction.
 */
export async function deleteBatchesAction(
  input: unknown
): Promise<ActionResult<{ deleted: number }>> {
  try {
    const s = await requireUserForAction()
    const parsed = batchIdsSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    const res = await deleteBatches(s.user, parsed.data.batchIds)
    revalidateBatches(parsed.data.batchIds)
    return ok({ deleted: res.deleted }, t.toast.batchesDeleted(res.deleted))
  } catch (e) {
    return failFrom(e, "library.deleteBatches")
  }
}

export async function deleteItemsAction(
  input: unknown
): Promise<ActionResult<{ deleted: number; batchDeleted: boolean }>> {
  try {
    const s = await requireUserForAction()
    const parsed = itemIdsSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    const res = await deleteItems(s.user, parsed.data.itemIds)
    revalidateBatches(res.batchIds)
    return ok(
      { deleted: res.deleted, batchDeleted: res.deletedBatchIds.length > 0 },
      t.toast.itemsDeleted(res.deleted)
    )
  } catch (e) {
    return failFrom(e, "library.deleteItems")
  }
}

export async function removeLogoAction(
  input: unknown
): Promise<ActionResult<{ removed: number }>> {
  try {
    const s = await requireUserForAction()
    const parsed = itemIdsSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    const res = await removeLogo(s.user, parsed.data.itemIds)
    revalidateBatches([])
    return ok(res, t.toast.logoRemoved(Math.max(1, res.removed)))
  } catch (e) {
    return failFrom(e, "library.removeLogo")
  }
}

export async function selectVersionAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const s = await requireUserForAction()
    const parsed = selectVersionSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    await selectVersion(s.user, parsed.data.itemId, parsed.data.version)
    revalidateBatches([])
    return ok(undefined, t.toast.versionSelected)
  } catch (e) {
    return failFrom(e, "library.selectVersion")
  }
}
