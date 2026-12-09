// Display title of a batch: its custom name ("Sửa thông tin lô"), else the prompt template name, else "Lô ảnh".
// Safe for client and server.
import { library as t } from "@/lib/i18n/vi/library"

/** Title when the batch has no custom name (template name or "Lô ảnh"). */
export function batchDefaultTitle(b: { templateName: string | null }): string {
  return b.templateName ?? t.card.untitled
}

export function batchTitle(b: {
  name: string | null
  templateName: string | null
}): string {
  return b.name ?? batchDefaultTitle(b)
}
