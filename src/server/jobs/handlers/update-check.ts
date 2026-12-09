// Job "update-check": check GitHub for a newer release (writes app_settings.update_state). Framework-free.
import { JOB_NAMES } from "../names"
import type { JobDefinition } from "../types"

export const updateCheckJob: JobDefinition = {
  name: JOB_NAMES.updateCheck,
  cron: "17 */6 * * *",
  queue: { expireInSeconds: 120, retryLimit: 1 },
  useJobSignal: true,
  handler: async (_data, ctx) => {
    ctx.log("update check not implemented yet")
    return { skipped: "not_implemented" }
  },
}
