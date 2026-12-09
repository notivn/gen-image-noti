// Recovers generation items that no job will ever run again (the runner alone cannot: it only acts when a job arrives).
//   1. "generating" / "processing" for longer than STALE_AFTER_MS: the worker died under it (SIGKILL, OOM, a stop that
//      timed out). Back to "queued" + a new job, or "failed" (too_many_attempts) past MAX_ATTEMPTS, or "cancelled"
//      when its batch was cancelled / deleted meanwhile.
//   2. "queued" for longer than QUEUED_ORPHAN_AFTER_MS with NO pending pg-boss job for it (enqueue failed after a
//      commit, a job lost with its worker, a re-send that threw): a new job.
// Safe to run any time and twice in a row: every change is guarded by the state it expects, claimItem (runner.ts) is
// atomic, so at worst a duplicate job finds the item taken and skips it. Run by the "generation-reaper" cron job and
// once at worker start. Framework-free (worker).
import { and, eq, inArray, lt, or, sql, type SQL } from "drizzle-orm"

import { studio as tStudio } from "@/lib/i18n/vi/studio"
import { safeErrorForLog } from "@/server/audit/safe-error"
import { db, withTx } from "@/server/db"
import { generationBatches, generationItems } from "@/server/db/schema"
import { PGBOSS_SCHEMA } from "@/server/jobs/boss"
import { JOB_NAMES } from "@/server/jobs/names"

import { itemCancelRequested, recomputeBatch } from "./batch-state"
import {
  enqueueItem,
  markItemsEnqueueFailed,
  type GenerateItemJobData,
} from "./enqueue"
import { MAX_ATTEMPTS, STALE_AFTER_MS } from "./runner"

/** a queued item this old without a pending job is re-sent (a fresh batch is still being enqueued before that) */
export const QUEUED_ORPHAN_AFTER_MS = 5 * 60_000
/** items handled per step and run (the next run continues) */
const REAPER_LIMIT = 500

export interface ReaperDeps {
  enqueue: (data: GenerateItemJobData, startAfterSec?: number) => Promise<void>
  /** the ids among `itemIds` that still have a created / retry / active generate-item job; null = cannot tell */
  pendingJobItemIds: (itemIds: readonly string[]) => Promise<Set<string> | null>
  now: () => Date
}

/** pg-boss job table lookup (schema PGBOSS_SCHEMA). null when pg-boss is not installed in this database. */
export async function pendingJobItemIds(
  itemIds: readonly string[]
): Promise<Set<string> | null> {
  if (itemIds.length === 0) return new Set()
  const table = `${PGBOSS_SCHEMA}.job`
  const reg = await db.execute<{ ok: boolean }>(
    sql`select to_regclass(${table}) is not null as ok`
  )
  if (!reg.rows[0]?.ok) return null
  const res = await db.execute<{ id: string | null }>(sql`
    select distinct j.data->>'itemId' as id
    from ${sql.identifier(PGBOSS_SCHEMA)}.job j
    where j.name = ${JOB_NAMES.generateItem}
      and j.state in ('created', 'retry', 'active')
      and j.data->>'itemId' in (${sql.join(
        itemIds.map((id) => sql`${id}`),
        sql`, `
      )})`)
  return new Set(res.rows.map((r) => r.id).filter((id): id is string => !!id))
}

export const defaultReaperDeps: ReaperDeps = {
  enqueue: enqueueItem,
  pendingJobItemIds,
  now: () => new Date(),
}

export interface ReapResult {
  /** abandoned running items put back in the queue (with a new job) */
  requeued: number
  /** abandoned running items failed (too many attempts) */
  failed: number
  /** abandoned running items of a cancelled / deleted batch */
  cancelled: number
  /** queued items without a job that got a new one */
  reenqueued: number
  /** items whose new job could not be sent (failed with enqueue_failed) */
  enqueueFailed: number
}

const t = tStudio.worker

function batchDeletedSql(): SQL<boolean> {
  return sql<boolean>`exists (select 1 from generation_batches rb where rb.id = ${generationItems.batchId} and rb.deleted_at is not null)`
}

/** Step 1 for one item (own transaction). */
async function recoverStale(
  item: { id: string; batchId: string },
  staleBefore: Date,
  now: Date
): Promise<"requeued" | "failed" | "cancelled" | null> {
  return withTx(async (tx) => {
    // batch row first: same lock order as cancelBatch / requeueItem
    await tx
      .select({ id: generationBatches.id })
      .from(generationBatches)
      .where(eq(generationBatches.id, item.batchId))
      .for("update")
    const abandoned = and(
      eq(generationItems.id, item.id),
      inArray(generationItems.status, ["generating", "processing"]),
      lt(generationItems.startedAt, staleBefore)
    )
    let outcome: "requeued" | "failed" | "cancelled" | null = null
    const cancelled = await tx
      .update(generationItems)
      .set({ status: "cancelled", finishedAt: now })
      .where(and(abandoned, or(itemCancelRequested(), batchDeletedSql())))
      .returning({ id: generationItems.id })
    if (cancelled.length) outcome = "cancelled"
    if (!outcome) {
      const failed = await tx
        .update(generationItems)
        .set({
          status: "failed",
          errorCode: "too_many_attempts",
          errorMessage: t.tooManyAttempts,
          finishedAt: now,
        })
        .where(
          and(abandoned, sql`${generationItems.attempts} >= ${MAX_ATTEMPTS}`)
        )
        .returning({ id: generationItems.id })
      if (failed.length) outcome = "failed"
    }
    if (!outcome) {
      const requeued = await tx
        .update(generationItems)
        .set({
          status: "queued",
          startedAt: null,
          errorCode: null,
          errorMessage: null,
        })
        .where(abandoned)
        .returning({ id: generationItems.id })
      if (requeued.length) outcome = "requeued"
    }
    if (outcome) await recomputeBatch(tx, item.batchId)
    return outcome
  })
}

export async function reapGenerationItems(
  deps: ReaperDeps = defaultReaperDeps,
  log: (msg: string) => void = () => {}
): Promise<ReapResult> {
  const now = deps.now()
  const result: ReapResult = {
    requeued: 0,
    failed: 0,
    cancelled: 0,
    reenqueued: 0,
    enqueueFailed: 0,
  }
  const toSend: string[] = []

  // 1. abandoned running items
  const staleBefore = new Date(now.getTime() - STALE_AFTER_MS)
  const stale = await db
    .select({ id: generationItems.id, batchId: generationItems.batchId })
    .from(generationItems)
    .where(
      and(
        inArray(generationItems.status, ["generating", "processing"]),
        lt(generationItems.startedAt, staleBefore)
      )
    )
    .limit(REAPER_LIMIT)
  for (const item of stale) {
    const outcome = await recoverStale(item, staleBefore, now)
    if (!outcome) continue
    result[outcome]++
    if (outcome === "requeued") toSend.push(item.id)
  }

  // 2. queued items without a job (the ones just re-queued above are skipped: they get their job below)
  const queuedBefore = new Date(now.getTime() - QUEUED_ORPHAN_AFTER_MS)
  const queued = await db
    .select({ id: generationItems.id })
    .from(generationItems)
    .where(
      and(
        eq(generationItems.status, "queued"),
        lt(generationItems.queuedAt, queuedBefore)
      )
    )
    .limit(REAPER_LIMIT)
  const candidates = queued
    .map((q) => q.id)
    .filter((id) => !toSend.includes(id))
  if (candidates.length) {
    const pending = await deps.pendingJobItemIds(candidates)
    if (pending === null) {
      log("pg-boss job table not found: queued items not checked")
    } else {
      for (const id of candidates)
        if (!pending.has(id)) {
          toSend.push(id)
          result.reenqueued++
        }
    }
  }

  // 3. one new job per recovered item; an item whose job cannot be sent is failed (never hangs as queued)
  const sendFailed: string[] = []
  for (const itemId of toSend) {
    try {
      await deps.enqueue({ itemId })
    } catch (e) {
      log(`re-enqueue ${itemId} failed: ${safeErrorForLog(e)}`)
      sendFailed.push(itemId)
    }
  }
  if (sendFailed.length) {
    await markItemsEnqueueFailed(sendFailed)
    result.enqueueFailed = sendFailed.length
  }
  return result
}
