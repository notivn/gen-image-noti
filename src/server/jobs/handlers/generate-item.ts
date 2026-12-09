// Job "generate-item": one image of a batch (pick account -> gateway -> image pipeline -> save). The body lives in
// src/server/generation/runner.ts (status transitions, error policy, idempotency).
// Framework-free (no "next/*" / "server-only"): runs in the pg-boss worker. Owned by the generation package.
import { safeErrorForLog } from "@/server/audit/safe-error"
import { checkDrain, DRAIN_RETRY_AFTER_SEC } from "@/server/generation/drain"
import {
  enqueueItem,
  markItemsEnqueueFailed,
  type GenerateItemJobData,
} from "@/server/generation/enqueue"
import { runGenerateItem } from "@/server/generation/runner"

import { JOB_NAMES } from "../names"
import type { JobDefinition } from "../types"

export type GenerateItemData = GenerateItemJobData

/** global max images in flight per worker (architecture.md §5); per-account limits are in generation/scheduler.ts */
export const GENERATE_ITEM_CONCURRENCY = 6

export const generateItemJob: JobDefinition<GenerateItemData> = {
  name: JOB_NAMES.generateItem,
  // Gemini times out at 360 s + post-processing; retries are decided by the runner (re-sent jobs), never by pg-boss
  queue: { expireInSeconds: 15 * 60, retryLimit: 0 },
  work: { localConcurrency: GENERATE_ITEM_CONCURRENCY },
  handler: async (data, ctx) => {
    if (!data || typeof data.itemId !== "string")
      return { skipped: "invalid job data" }
    // an update is draining the worker: start nothing new, run this item again later
    if (await checkDrain()) {
      try {
        // same data (retry count, exclude, wait start) so postponing changes nothing else
        await enqueueItem(data, DRAIN_RETRY_AFTER_SEC)
      } catch (e) {
        ctx.log(`generate-item: postpone failed: ${safeErrorForLog(e)}`)
        await markItemsEnqueueFailed([data.itemId])
        return { skipped: "update_drain", enqueueFailed: true }
      }
      ctx.log("generate-item: update in progress, item postponed")
      return { skipped: "update_drain" }
    }
    return runGenerateItem(data, ctx)
  },
}
