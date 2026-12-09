// pg-boss queue names (one place: web sends, worker registers). Framework-free.
export const JOB_NAMES = {
  /** generate ONE image of a batch item (1 gateway request = 1 image, AGENTS.md rule 8) */
  generateItem: "generate-item",
  /** check GitHub for a newer release (cron) */
  updateCheck: "update-check",
  /** remove files of soft-deleted assets / old temp files (cron) */
  mediaCleanup: "media-cleanup",
  /** re-queue generation items abandoned by a dead worker / a lost job (cron + worker start) */
  generationReaper: "generation-reaper",
} as const

export type JobName = (typeof JOB_NAMES)[keyof typeof JOB_NAMES]

/** Queues of removed features: unscheduled + deleted at worker start (none yet). */
export const RETIRED_JOB_NAMES: readonly string[] = []
