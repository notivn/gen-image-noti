// Job "update-check": ask GitHub for the newest release of UPDATE_REPO and store it in app_settings.update_state
// (src/server/updates/check.ts). Cron every 6 h + one run at worker start + on demand ("Kiểm tra ngay", with the admin
// as actor for the activity log). Never fails for GitHub problems: they are stored as update_state.checkError.
// Framework-free (bundled into dist/worker.mjs).
import { runUpdateCheck } from "@/server/updates/check"

import { JOB_NAMES } from "../names"
import type { JobDefinition } from "../types"

export const updateCheckJob: JobDefinition = {
  name: JOB_NAMES.updateCheck,
  cron: "25 */6 * * *",
  runOnStart: true,
  queue: { expireInSeconds: 120, retryLimit: 1, retryDelay: 60 },
  useJobSignal: true,
  handler: async (data, ctx) => {
    const r = await runUpdateCheck(data, { signal: ctx.signal })
    if (r.ok)
      return {
        ok: true,
        latest: r.release.version,
        ...(r.reused ? { reused: true } : {}),
      }
    ctx.log(`update check failed: ${r.code}`)
    return { ok: false, code: r.code }
  },
}
