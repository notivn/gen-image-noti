// Job handlers registered by scripts/worker.ts (through ./registry.ts). To add a job: give it a name in ./names.ts,
// write its JobDefinition (framework-free: no "next/*" / "server-only"), append it to JOBS below.
// Stubs for now: generation, update check and media cleanup are implemented by later work packages.
import { JOB_NAMES } from "./names"
import type { JobDefinition } from "./types"

export interface GenerateItemData {
  itemId: string
}

/** One image of a batch: pick account -> gateway -> image pipeline -> save. Retries are decided by the handler. */
export const generateItemJob: JobDefinition<GenerateItemData> = {
  name: JOB_NAMES.generateItem,
  queue: { expireInSeconds: 15 * 60, retryLimit: 0 },
  work: { localConcurrency: 2 },
  handler: async () => {
    throw new Error("generate-item: not implemented")
  },
}

/** Check GitHub for a newer release (writes app_settings.update_state). */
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

/** Remove files of soft-deleted assets and stale temp files (idempotent). */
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const JOBS: JobDefinition<any>[] = [
  generateItemJob,
  updateCheckJob,
  mediaCleanupJob,
]
