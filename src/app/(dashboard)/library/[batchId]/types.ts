// Client-side shapes of /library/[batchId]: server actions passed down from the page (client code never imports
// src/server at runtime) + the read-model types re-exported for the client components.
import type { ActionResult } from "@/lib/action-result"

export type {
  BatchDetail,
  BatchItemView,
  BatchStatusPayload,
  ItemVersionView,
} from "@/server/services/library"
export type {
  BatchExtraPrompt,
  ExtendTemplateOption,
  ItemPrompt,
} from "@/server/services/library"
export type { LogoPresetOption } from "@/server/services/output-versions"

/** folder choice of "Sửa thông tin lô" */
export interface FolderOption {
  id: string
  name: string
}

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
  updateInfo: (
    input: unknown
  ) => Promise<
    ActionResult<{ renamed: boolean; moved: boolean; retagged: boolean }>
  >
  createFolder: (
    input: unknown
  ) => Promise<ActionResult<{ id: string; name: string }>>
  /** "Tạo tiếp" */
  extend: (input: unknown) => Promise<ActionResult<{ added: number }>>
  /** "Sửa và tạo lại" one failed image in place */
  editRetryItem: (input: unknown) => Promise<ActionResult<{ itemId: string }>>
}

/**
 * Image grid of the batch page (and its skeleton). Phones: 2 columns. sm+: auto-fill with `minmax(<min>, 1fr)`, so the
 * column count comes from the min width (a capped `minmax(min, max)` track makes the browser count columns from the
 * MAX, which left one huge column in a 700px panel). Few images (<= 4) use a larger min so they stay big on wide
 * screens; many images pack more, smaller columns. Classes are written out in full for Tailwind.
 */
export const ITEM_GRID =
  "grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] sm:gap-3 xl:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] 2xl:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]"
const ITEM_GRID_FEW =
  "grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] sm:gap-3 xl:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] 2xl:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))]"

export function itemGridClass(count: number): string {
  return count <= 4 ? ITEM_GRID_FEW : ITEM_GRID
}
