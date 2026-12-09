"use server"
// Thư viện organisation actions: "Sửa thông tin lô" (name, folder, tags) and "Quản lý thư mục" (create / rename /
// delete shared folders). requireUserForAction -> zod (src/lib/schemas/library.ts) -> service
// (src/server/services/batch-organize.ts, activity log in the same transaction) -> revalidate.
import { revalidatePath } from "next/cache"

import { fail, ok, type ActionResult } from "@/lib/action-result"
import { library as t } from "@/lib/i18n/vi/library"
import { zodFieldErrors } from "@/lib/schemas/auth"
import {
  createFolderSchema,
  folderIdSchema,
  renameFolderSchema,
  updateBatchInfoSchema,
} from "@/lib/schemas/library"
import { toUserMessage } from "@/server/auth/errors"
import { requireUserForAction } from "@/server/auth/session"
import {
  createFolder,
  deleteFolder,
  renameFolder,
  updateBatchInfo,
  type BatchInfoChange,
} from "@/server/services/batch-organize"
import { LibraryError } from "@/server/services/library"

function failFrom(e: unknown, context: string): ActionResult<never> {
  if (e instanceof LibraryError) return fail(e.message)
  return fail(toUserMessage(e, context))
}

function invalid(error: Parameters<typeof zodFieldErrors>[0]) {
  return fail(
    error.issues[0]?.message ?? t.errors.notFound,
    zodFieldErrors(error)
  )
}

/** Library list, overview and every batch page (folder names show on all of them). */
function revalidateLibrary(batchId?: string) {
  revalidatePath("/library")
  revalidatePath("/")
  if (batchId) revalidatePath(`/library/${batchId}`)
  else revalidatePath("/library/[batchId]", "page")
}

/** "Sửa thông tin lô": name + folder + tags in one save. */
export async function updateBatchInfoAction(
  input: unknown
): Promise<ActionResult<BatchInfoChange>> {
  try {
    const s = await requireUserForAction()
    const parsed = updateBatchInfoSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    const change = await updateBatchInfo(s.user, parsed.data)
    revalidateLibrary(parsed.data.batchId)
    return ok(change, t.toast.infoSaved)
  } catch (e) {
    return failFrom(e, "library.updateBatchInfo")
  }
}

export async function createFolderAction(
  input: unknown
): Promise<ActionResult<{ id: string; name: string }>> {
  try {
    const s = await requireUserForAction()
    const parsed = createFolderSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    const folder = await createFolder(s.user, parsed.data.name)
    revalidateLibrary()
    return ok(folder, t.toast.folderCreated(folder.name))
  } catch (e) {
    return failFrom(e, "library.createFolder")
  }
}

export async function renameFolderAction(
  input: unknown
): Promise<ActionResult<{ id: string; name: string }>> {
  try {
    const s = await requireUserForAction()
    const parsed = renameFolderSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    const res = await renameFolder(
      s.user,
      parsed.data.folderId,
      parsed.data.name
    )
    if (res.changed) revalidateLibrary()
    return ok({ id: res.id, name: res.name }, t.toast.folderRenamed)
  } catch (e) {
    return failFrom(e, "library.renameFolder")
  }
}

export async function deleteFolderAction(
  input: unknown
): Promise<ActionResult<{ unfiled: number }>> {
  try {
    const s = await requireUserForAction()
    const parsed = folderIdSchema.safeParse(input)
    if (!parsed.success) return invalid(parsed.error)
    const res = await deleteFolder(s.user, parsed.data.folderId)
    revalidateLibrary()
    return ok(res, t.toast.folderDeleted)
  } catch (e) {
    return failFrom(e, "library.deleteFolder")
  }
}
