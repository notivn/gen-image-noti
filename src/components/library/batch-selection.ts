// Pure helpers of the batch multi-select on /library (which cards can be selected, toggle, what the delete confirm
// says). Safe for client and server.
import { isTerminalBatch } from "./batch-poll"

/** The fields of a library card the selection needs. */
export interface SelectableBatch {
  id: string
  status: string
  doneCount: number
  /** owner or admin: only those batches can be selected (deleted) */
  canManage: boolean
}

/** New set with `id` added or removed. */
export function toggleId(
  selected: ReadonlySet<string>,
  id: string
): Set<string> {
  const next = new Set(selected)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

/** Ids of the loaded batches the viewer may delete ("Chọn tất cả"). */
export function manageableIds(items: readonly SelectableBatch[]): string[] {
  return items.filter((b) => b.canManage).map((b) => b.id)
}

/** What the bulk delete confirmation reports: the ids (list order), finished images, running batches. */
export function selectionSummary(
  items: readonly SelectableBatch[],
  selected: ReadonlySet<string>
): { ids: string[]; images: number; running: number } {
  const chosen = items.filter((b) => b.canManage && selected.has(b.id))
  return {
    ids: chosen.map((b) => b.id),
    images: chosen.reduce((n, b) => n + b.doneCount, 0),
    running: chosen.filter((b) => !isTerminalBatch(b.status)).length,
  }
}
