// When is a running generation item ("generating" / "processing") abandoned by its worker? Two signals:
//   - heartbeat: the runner refreshes heartbeat_at every HEARTBEAT_MS while it holds the item; none for
//     HEARTBEAT_STALE_MS = the worker died (tsx watch / deploy restart, crash, OOM). Recovered in ~2-3 minutes.
//   - hard cap: started more than STALE_AFTER_MS ago (also covers items claimed before heartbeats existed).
// Shared by claimItem / runGenerateItem (runner.ts) and the reaper. Times are app-clock (JS Date), like started_at,
// so a Node / Postgres clock drift cannot reap a live item. Framework-free (worker).
import { and, eq, inArray, lt, or, type SQL } from "drizzle-orm"

import { db } from "@/server/db"
import { generationItems } from "@/server/db/schema"

/** an item running for longer than this is considered abandoned whatever its heartbeat */
export const STALE_AFTER_MS = 12 * 60_000
/** heartbeat period of a running item */
export const HEARTBEAT_MS = 30_000
/** no heartbeat for this long = its worker is gone (4 missed beats: a busy event loop or a slow DB is not enough) */
export const HEARTBEAT_STALE_MS = 2 * 60_000

export function isAbandoned(
  item: { startedAt: Date | null; heartbeatAt: Date | null },
  now: Date
): boolean {
  const t = now.getTime()
  if (item.startedAt && t - item.startedAt.getTime() >= STALE_AFTER_MS)
    return true
  return (
    !!item.heartbeatAt && t - item.heartbeatAt.getTime() >= HEARTBEAT_STALE_MS
  )
}

/** SQL twin of isAbandoned, including the running-status check. */
export function abandonedSql(now: Date): SQL {
  return and(
    inArray(generationItems.status, ["generating", "processing"]),
    or(
      lt(generationItems.startedAt, new Date(now.getTime() - STALE_AFTER_MS)),
      lt(
        generationItems.heartbeatAt,
        new Date(now.getTime() - HEARTBEAT_STALE_MS)
      )
    )
  )!
}

/**
 * Keep the item alive while this worker works on it. Returns stop(). Best effort: a failed beat is retried at the next
 * tick; the update only touches the item while it is still running.
 */
export function startHeartbeat(
  itemId: string,
  log: (msg: string) => void = () => {}
): () => void {
  const beat = () =>
    db
      .update(generationItems)
      .set({ heartbeatAt: new Date() })
      .where(
        and(
          eq(generationItems.id, itemId),
          inArray(generationItems.status, ["generating", "processing"])
        )
      )
      .then(
        () => undefined,
        (e: unknown) =>
          log(
            `heartbeat ${itemId} failed: ${e instanceof Error ? e.name : "error"}`
          )
      )
  const timer = setInterval(() => void beat(), HEARTBEAT_MS)
  timer.unref()
  return () => clearInterval(timer)
}
