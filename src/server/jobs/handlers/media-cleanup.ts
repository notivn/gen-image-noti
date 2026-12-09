// Job "media-cleanup": remove files of soft-deleted assets and stale temp files (idempotent). Framework-free.
import { JOB_NAMES } from "../names"
import type { JobDefinition } from "../types"

export const mediaCleanupJob: JobDefinition = {
  name: JOB_NAMES.mediaCleanup,
  cron: "40 3 * * *",
  queue: { expireInSeconds: 30 * 60, retryLimit: 1 },
  useJobSignal: true,
  handler: async (_data, ctx) => {
    ctx.log("media cleanup not implemented yet")
    return { skipped: "not_implemented" }
  },
}
