// Job "generation-reaper" (every minute + once at worker start, idempotent): recovers generation items abandoned by a
// dead worker or a lost job (src/server/generation/reaper.ts). Framework-free (bundled into dist/worker.mjs).
import { reapGenerationItems } from "@/server/generation/reaper"

import { JOB_NAMES } from "../names"
import type { JobDefinition } from "../types"

export const generationReaperJob: JobDefinition = {
  name: JOB_NAMES.generationReaper,
  cron: "* * * * *",
  // every minute: a dead worker's item (no heartbeat for 2 min) is back in the queue within ~3 min; a missed run is
  // caught up by the next one
  queue: { expireInSeconds: 50, retryLimit: 0 },
  handler: async (_data, ctx) => reapGenerationItems(undefined, ctx.log),
}
