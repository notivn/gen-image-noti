// Job "generate-item": one image of a batch (pick account -> gateway -> image pipeline -> save).
// Framework-free (no "next/*" / "server-only"): runs in the pg-boss worker. Owned by the generation package.
import { JOB_NAMES } from "../names"
import type { JobDefinition } from "../types"

export interface GenerateItemData {
  itemId: string
}

export const generateItemJob: JobDefinition<GenerateItemData> = {
  name: JOB_NAMES.generateItem,
  queue: { expireInSeconds: 15 * 60, retryLimit: 0 },
  work: { localConcurrency: 2 },
  handler: async () => {
    throw new Error("generate-item: not implemented")
  },
}
