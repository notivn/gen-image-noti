// Client-side shapes of /library/[batchId]: server actions passed down from the page (client code never imports
// src/server at runtime) + the read-model types re-exported for the client components.
import type { ActionResult } from "@/lib/action-result"

export type {
  BatchDetail,
  BatchItemView,
  BatchStatusPayload,
  ItemVersionView,
} from "@/server/services/library"
export type { LogoPresetOption } from "@/server/services/output-versions"

export interface BatchActions {
  retryItems: (input: unknown) => Promise<ActionResult<{ retried: number }>>
  retryFailed: (input: unknown) => Promise<ActionResult<{ retried: number }>>
  cancel: (input: unknown) => Promise<ActionResult>
  deleteBatch: (input: unknown) => Promise<ActionResult>
  deleteItems: (
    input: unknown
  ) => Promise<ActionResult<{ deleted: number; batchDeleted: boolean }>>
  applyLogo: (input: unknown) => Promise<ActionResult<{ applied: number }>>
  removeLogo: (input: unknown) => Promise<ActionResult<{ removed: number }>>
  selectVersion: (input: unknown) => Promise<ActionResult>
}
