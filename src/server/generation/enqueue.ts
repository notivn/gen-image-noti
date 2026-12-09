// Queueing helpers shared by createBatch, retry (batch-control) and the runner (re-enqueue while waiting / retrying),
// plus the per-batch EXIF seed. Framework-free (web + worker).
import { and, eq, inArray } from "drizzle-orm"

import { studio as t } from "@/lib/i18n/vi/studio"
import { safeErrorForLog } from "@/server/audit/safe-error"
import { withTx } from "@/server/db"
import { generationItems } from "@/server/db/schema"
import { seedFromString } from "@/server/image/rng"
import { sendJob } from "@/server/jobs/boss"
import { JOB_NAMES } from "@/server/jobs/names"

import { recomputeBatch } from "./batch-state"

/** data of a generate-item job */
export interface GenerateItemJobData {
  itemId: string
  /** transient-error retries already spent (timeout / busy / internal), max MAX_TRANSIENT_RETRIES */
  retry?: number
  /** accounts that failed this item recently (auth / usage limit) - skipped on the next pick */
  exclude?: string[]
}

/**
 * One EXIF seed per batch (ExifOptions.seed), derived from the batch id: every item shares it, so capture times are
 * ordered by item index and never collide. Deterministic - a re-render of the same item gets the same EXIF.
 */
export function exifSeedFor(batchId: string): number {
  return seedFromString(`exif:${batchId}`)
}

/** Send one generate-item job. `startAfterSec` delays it (waiting for an account, backoff). */
export async function enqueueItem(
  data: GenerateItemJobData,
  startAfterSec?: number
): Promise<void> {
  await sendJob(
    JOB_NAMES.generateItem,
    data,
    startAfterSec
      ? { startAfter: Math.max(1, Math.round(startAfterSec)) }
      : undefined
  )
}

/** Send one generate-item job per item. Returns the ids that could not be queued. */
export async function enqueueItems(
  itemIds: readonly string[],
  startAfterSec?: number
): Promise<string[]> {
  const failed: string[] = []
  for (const itemId of itemIds) {
    try {
      await enqueueItem({ itemId }, startAfterSec)
    } catch (e) {
      console.error(
        `[generation] enqueue ${itemId} failed: ${safeErrorForLog(e)}`
      )
      failed.push(itemId)
    }
  }
  return failed
}

/** Items whose job could not be sent: failed with a "retry" hint, so they never hang as queued forever. */
export async function markEnqueueFailed(
  batchId: string,
  itemIds: readonly string[]
): Promise<void> {
  if (itemIds.length === 0) return
  await withTx(async (tx) => {
    await tx
      .update(generationItems)
      .set({
        status: "failed",
        errorCode: "enqueue_failed",
        errorMessage: t.validation.enqueueFailed,
        finishedAt: new Date(),
      })
      .where(
        and(
          inArray(generationItems.id, [...itemIds]),
          eq(generationItems.status, "queued")
        )
      )
    await recomputeBatch(tx, batchId)
  })
}
