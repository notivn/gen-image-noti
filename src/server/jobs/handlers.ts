// Job handlers registered by scripts/worker.ts (through ./registry.ts). To add a job: give it a name in ./names.ts,
// write its JobDefinition in ./handlers/<name>.ts (framework-free: no "next/*" / "server-only"), append it to JOBS.
import type { JobDefinition } from "./types"
import { generateItemJob } from "./handlers/generate-item"
import { generationReaperJob } from "./handlers/generation-reaper"
import { mediaCleanupJob } from "./handlers/media-cleanup"
import { updateCheckJob } from "./handlers/update-check"

export type { GenerateItemData } from "./handlers/generate-item"
export { generateItemJob, generationReaperJob, mediaCleanupJob, updateCheckJob }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const JOBS: JobDefinition<any>[] = [
  generateItemJob,
  updateCheckJob,
  mediaCleanupJob,
  generationReaperJob,
]
