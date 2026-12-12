// Retry failed items / cancel a batch (team brief contract; the library actions call these).
// - retryItems: failed -> queued (attempts reset: a user retry is a fresh start, error cleared), one new generate-item
//   job each, batch back to running.
// - cancelBatch: queued items -> cancelled and the batch remembers the cancel (cancel_requested_at); items already
//   generating/processing finish normally, but one that would go back to the queue (error, worker restart) is
//   cancelled instead (runner.ts / reaper.ts check itemCancelRequested).
// Both check ownership (staff: own batches only; admin: all), write the activity log in the same transaction and
// recompute the batch counters. Framework-free (web actions + tests).
import { and, eq, inArray, isNull, sql } from "drizzle-orm"

import { common } from "@/lib/i18n/vi/common"
import { actorOf, logActivity } from "@/server/audit/activity"
import { withTx, type Tx } from "@/server/db"
import type { BatchStatus } from "@/server/db/enums"
import { generationBatches, generationItems } from "@/server/db/schema"

import type { BatchActor } from "./batch-service"
import { recomputeBatch } from "./batch-state"
import { enqueueItems, markEnqueueFailed } from "./enqueue"

/**
 * Not allowed / not found. Named "AuthorizationError" so toUserMessage (server/auth/errors.ts) shows its message;
 * defined here because auth/session.ts pulls next/* (not allowed in worker-shared code).
 */
export class BatchAccessError extends Error {
  constructor(message: string = common.forbidden) {
    super(message)
    this.name = "AuthorizationError"
  }
}

/** Staff touch only their own batches; admins every batch (same rule as auth/session.ts canAccessOwned). */
function canAccessOwned(actor: BatchActor, ownerId: string): boolean {
  return actor.role === "admin" || actor.id === ownerId
}

/** Columns a user retry resets: the item goes back to the queue as a fresh run (also "Sửa và tạo lại" in place). */
export function retryResetFields() {
  return {
    status: "queued",
    // MAX_ATTEMPTS counts the tries of ONE run; a user retry must not fail at once with too_many_attempts
    attempts: 0,
    errorCode: null,
    errorMessage: null,
    startedAt: null,
    finishedAt: null,
    // DB clock, like cancel_requested_at: a retry after a cancel must compare as "after"
    queuedAt: sql`now()`,
  } as const
}

export interface RetryResult {
  /** items put back in the queue */
  retried: string[]
  /** items skipped (not failed, not found or not allowed) */
  skipped: string[]
}

export async function retryItems(
  itemIds: readonly string[],
  actor: BatchActor
): Promise<RetryResult> {
  const ids = [...new Set(itemIds)]
  if (ids.length === 0) return { retried: [], skipped: [] }
  const byBatch = await withTx(async (tx) => {
    const rows = await tx
      .select({
        id: generationItems.id,
        status: generationItems.status,
        batchId: generationItems.batchId,
        ownerId: generationBatches.ownerId,
      })
      .from(generationItems)
      .innerJoin(
        generationBatches,
        eq(generationBatches.id, generationItems.batchId)
      )
      .where(
        and(
          inArray(generationItems.id, ids),
          isNull(generationBatches.deletedAt)
        )
      )
      // lock the items so a concurrent retry cannot double-enqueue
      .for("update", { of: generationItems })
    const allowed = rows.filter(
      (r) => r.status === "failed" && canAccessOwned(actor, r.ownerId)
    )
    if (
      rows.some((r) => !canAccessOwned(actor, r.ownerId)) &&
      allowed.length === 0
    )
      throw new BatchAccessError()
    if (allowed.length === 0) return new Map<string, string[]>()
    await tx
      .update(generationItems)
      .set(retryResetFields())
      .where(
        and(
          inArray(
            generationItems.id,
            allowed.map((r) => r.id)
          ),
          eq(generationItems.status, "failed")
        )
      )
    const grouped = new Map<string, string[]>()
    for (const r of allowed)
      grouped.set(r.batchId, [...(grouped.get(r.batchId) ?? []), r.id])
    for (const [batchId, batchItems] of grouped) {
      await recomputeBatch(tx, batchId)
      await logActivity(tx, {
        actor: actorOf(actor),
        action: "item.retry",
        target: { type: "generation_batch", id: batchId },
        metadata: { items: batchItems.length },
      })
    }
    return grouped
  })

  const retried: string[] = []
  for (const [batchId, batchItems] of byBatch) {
    const failed = await enqueueItems(batchItems)
    await markEnqueueFailed(batchId, failed)
    retried.push(...batchItems.filter((id) => !failed.includes(id)))
  }
  return { retried, skipped: ids.filter((id) => !retried.includes(id)) }
}

export interface CancelResult {
  /** queued items that were cancelled */
  cancelled: number
  /** batch status after the cancel (running until in-flight items finish) */
  status: BatchStatus
}

/** Throws BatchAccessError when the batch is missing, deleted or not the actor's (no existence oracle). */
export async function cancelBatch(
  batchId: string,
  actor: BatchActor
): Promise<CancelResult> {
  return withTx((tx) => cancelBatchInTx(tx, batchId, actor))
}

/** cancelBatch inside the caller's transaction (bulk delete on /library: cancel + delete all-or-nothing). */
export async function cancelBatchInTx(
  tx: Tx,
  batchId: string,
  actor: BatchActor
): Promise<CancelResult> {
  const [batch] = await tx
    .select({
      id: generationBatches.id,
      ownerId: generationBatches.ownerId,
    })
    .from(generationBatches)
    .where(
      and(
        eq(generationBatches.id, batchId),
        isNull(generationBatches.deletedAt)
      )
    )
    .for("update")
  if (!batch || !canAccessOwned(actor, batch.ownerId))
    throw new BatchAccessError()
  // remembered so a running item is not re-queued after the cancel (batch-state.ts itemCancelRequested)
  await tx
    .update(generationBatches)
    .set({ cancelRequestedAt: sql`now()` })
    .where(eq(generationBatches.id, batchId))
  const cancelled = await tx
    .update(generationItems)
    .set({ status: "cancelled", finishedAt: new Date() })
    .where(
      and(
        eq(generationItems.batchId, batchId),
        eq(generationItems.status, "queued")
      )
    )
    .returning({ id: generationItems.id })
  const status = (await recomputeBatch(tx, batchId))!
  await logActivity(tx, {
    actor: actorOf(actor),
    action: "batch.cancel",
    target: { type: "generation_batch", id: batchId },
    metadata: { cancelled: cancelled.length },
  })
  return { cancelled: cancelled.length, status }
}
