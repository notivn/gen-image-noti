// Client-side shapes of the Kho components: server actions are passed down as props from the pages (client code
// never imports src/server), read models are type-only imports of the services.
import type { ActionResult } from "@/lib/action-result"
import type { PromptTemplateListItem } from "@/server/services/prompt-templates"

export type { CharacterItem } from "@/server/services/characters"
export type { CharacterTagItem } from "@/server/services/character-tags"
export type { LogoPresetItem } from "@/server/services/logo-presets"
export type {
  PromptTemplateDetail,
  PromptTemplateListItem,
  PromptTemplateRevisionView,
} from "@/server/services/prompt-templates"

type Action<T = undefined> = (input: unknown) => Promise<ActionResult<T>>

/** a list row: the template + whether the viewer starred it */
export type PromptTemplateRow = PromptTemplateListItem & { starred: boolean }

export interface PromptTemplateActions {
  create: Action<{ id: string }>
  update: Action<{ changed: boolean }>
  setActive: Action
  /** the signed-in user's own star (starred templates come first in Tạo ảnh) */
  setStar: Action
  duplicate: Action<{ id: string }>
  remove: Action<{ result: "deleted" | "archived" }>
  restore: Action<{ changed: boolean }>
}

export interface CharacterActions {
  create: Action<{ id: string }>
  update: Action<{ changed: boolean }>
  remove: Action<{ result: "deleted" | "hidden" }>
  createTags: Action<{ created: number }>
  renameTag: Action<{ changed: boolean }>
  removeTag: Action<{ deleted: true }>
}

export interface LogoPresetActions {
  create: Action<{ id: string }>
  update: Action<{ changed: boolean }>
  setDefault: Action
  remove: Action
  preview: (
    form: FormData
  ) => Promise<ActionResult<{ dataUrl: string; width: number; height: number }>>
}
