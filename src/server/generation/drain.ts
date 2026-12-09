// Update drain on the worker side: while the updater holds the drain flag (src/server/updates/check.ts), no new image
// generation starts. generate-item jobs that arrive are re-sent for later, and once nothing is generating any more the
// worker acknowledges the drain so the updater can continue without waiting for its timeout. Framework-free.
import { inArray, sql } from "drizzle-orm"

import { db } from "@/server/db"
import { generationItems } from "@/server/db/schema"
import { acknowledgeDrain, readDrainFlag } from "@/server/updates/check"

/** delay of a generate-item job re-sent during a drain */
export const DRAIN_RETRY_AFTER_SEC = 60

/** number of items currently in flight (generating / post-processing) */
async function itemsInFlight(): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(generationItems)
    .where(inArray(generationItems.status, ["generating", "processing"]))
  return Number(row?.n ?? 0)
}

/**
 * Returns the active drain (or null). When `acknowledge` is set and nothing is in flight, writes the worker's
 * acknowledgement for that drain request.
 */
export async function checkDrain({
  acknowledge = true,
  inFlight = itemsInFlight,
}: {
  acknowledge?: boolean
  /** test seam: number of items in flight */
  inFlight?: () => Promise<number>
} = {}): Promise<{ requestId: string } | null> {
  const drain = await readDrainFlag()
  if (!drain) return null
  if (acknowledge && (await inFlight()) === 0)
    await acknowledgeDrain(drain.requestId)
  return { requestId: drain.requestId }
}
