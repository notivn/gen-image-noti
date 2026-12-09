// Server actions the /settings/updates page passes to its client components (client code never imports @/server/*).
import type { ActionResult } from "@/lib/action-result"
import type { UpdateStatus } from "@/lib/update-types"

export interface UpdateActions {
  check: () => Promise<
    ActionResult<{ status: UpdateStatus; error: string | null }>
  >
  start: (
    input: unknown
  ) => Promise<
    ActionResult<{ id: string; fromVersion: string; targetVersion: string }>
  >
}
