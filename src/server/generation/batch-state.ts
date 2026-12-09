// Batch status + counters, always DERIVED from the items (never incremented blindly): a job that runs twice, a retry or
// a cancel can never make done_count / failed_count drift. Call recomputeBatch in the same transaction as the item
// change. State machine (team brief): batch queued -> running -> done | partial | failed | cancelled.
// Framework-free (worker + web).
import { eq, sql, type SQL } from "drizzle-orm"

import type { DbOrTx } from "@/server/db"
import type { BatchStatus } from "@/server/db/enums"
import { generationBatches, generationItems } from "@/server/db/schema"

export interface ItemCounts {
  total: number
  done: number
  failed: number
  cancelled: number
  /** queued + generating + processing */
  active: number
  /** items that ever left the queue (generating, processing, done, failed) */
  started: number
}

const TERMINAL: ReadonlySet<BatchStatus> = new Set([
  "done",
  "partial",
  "failed",
  "cancelled",
])

export function isTerminalBatch(status: string): boolean {
  return TERMINAL.has(status as BatchStatus)
}

/**
 * SQL condition on a generation_items row: its batch was cancelled ("Huỷ lô") AFTER the item was queued, so the item
 * must not start / run again (cancel_requested_at, batch-control.ts cancelBatch). Items retried after the cancel have
 * a later queued_at and are not affected. Usable in WHERE of a select / update on generation_items.
 */
export function itemCancelRequested(): SQL<boolean> {
  return sql<boolean>`exists (select 1 from generation_batches cb where cb.id = ${generationItems.batchId} and cb.cancel_requested_at >= ${generationItems.queuedAt})`
}

/** Pure: the batch status for these item counts. */
export function deriveBatchStatus(c: ItemCounts): BatchStatus {
  if (c.active > 0) return c.started > 0 ? "running" : "queued"
  if (c.cancelled > 0) return "cancelled"
  if (c.failed === 0) return "done"
  if (c.done === 0) return "failed"
  return "partial"
}

export async function countItems(
  tx: DbOrTx,
  batchId: string
): Promise<ItemCounts> {
  const [row] = await tx
    .select({
      total: sql<number>`count(*)::int`,
      done: sql<number>`count(*) filter (where ${generationItems.status} = 'done')::int`,
      failed: sql<number>`count(*) filter (where ${generationItems.status} = 'failed')::int`,
      cancelled: sql<number>`count(*) filter (where ${generationItems.status} = 'cancelled')::int`,
      active: sql<number>`count(*) filter (where ${generationItems.status} in ('queued', 'generating', 'processing'))::int`,
      started: sql<number>`count(*) filter (where ${generationItems.status} in ('generating', 'processing', 'done', 'failed'))::int`,
    })
    .from(generationItems)
    .where(eq(generationItems.batchId, batchId))
  return (
    row ?? { total: 0, done: 0, failed: 0, cancelled: 0, active: 0, started: 0 }
  )
}

/**
 * Lock the batch row, recount its items and store status / done_count / failed_count / finished_at.
 * Returns the new status (null when the batch does not exist).
 */
export async function recomputeBatch(
  tx: DbOrTx,
  batchId: string
): Promise<BatchStatus | null> {
  const locked = await tx
    .select({ id: generationBatches.id })
    .from(generationBatches)
    .where(eq(generationBatches.id, batchId))
    .for("update")
  if (locked.length === 0) return null
  const counts = await countItems(tx, batchId)
  const status = deriveBatchStatus(counts)
  const terminal = isTerminalBatch(status)
  await tx
    .update(generationBatches)
    .set({
      status,
      doneCount: counts.done,
      failedCount: counts.failed,
      finishedAt: terminal
        ? sql`coalesce(${generationBatches.finishedAt}, now())`
        : null,
      updatedAt: new Date(),
    })
    .where(eq(generationBatches.id, batchId))
  return status
}
