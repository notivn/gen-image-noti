// The two photo collections of the Kho that share one set of components (grid, add/edit dialog, label manager,
// studio picker): characters (Nhân vật) and backgrounds (Ảnh nền). Only texts, the upload kind and the studio link
// differ; data shapes and actions are the same (services/characters.ts and services/backgrounds.ts).
import { assets as tAssets } from "@/lib/i18n/vi/assets"

export type KhoKind = "character" | "background"

export function khoTexts(kind: KhoKind = "character") {
  return kind === "background"
    ? { items: tAssets.backgrounds, tags: tAssets.backgroundTags }
    : { items: tAssets.characters, tags: tAssets.tags }
}

/** "Dùng để ghép" / "Dùng để tạo ảnh": the studio with this entry pre-selected. */
export function studioHrefFor(kind: KhoKind, id: string): string {
  const q: Record<string, string> =
    kind === "background"
      ? { background: id }
      : { mode: "compose", character: id }
  return `/studio?${new URLSearchParams(q).toString()}`
}
