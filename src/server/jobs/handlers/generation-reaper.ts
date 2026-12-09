// Job "generation-reaper" (every 5 min + once at worker start, idempotent): recovers generation items abandoned by a
// dead worker or a lost job (src/server/generation/reaper.ts). Framework-free (bundled into dist/worker.mjs).
import { reapGenerationItems } from "@/server/generation/reaper"

import { JOB_NAMES } from "../names"
import type { JobDefinition } from "../types"

export const generationReaperJob: JobDefinition = {
  name: JOB_NAMES.generationReaper,
  cron: "*/5 * * * *",
  // a missed run is caught up by the next one 5 minutes later
  queue: { expireInSeconds: 4 * 60, retryLimit: 0 },
  handler: async (_data, ctx) => reapGenerationItems(undefined, ctx.log),
}
