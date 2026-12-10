// Server actions of the prompt template pages (Quản trị → Prompt mẫu), bundled as the PromptTemplateActions prop of
// the client components.
import type { PromptTemplateActions } from "@/components/assets/types"
import {
  createPromptTemplateAction,
  deletePromptTemplateAction,
  duplicatePromptTemplateAction,
  restorePromptTemplateRevisionAction,
  setPromptTemplateActiveAction,
  setTemplateStarAction,
  updatePromptTemplateAction,
} from "@/server/actions/assets"

export const promptTemplateActions: PromptTemplateActions = {
  create: createPromptTemplateAction,
  update: updatePromptTemplateAction,
  setActive: setPromptTemplateActiveAction,
  setStar: setTemplateStarAction,
  duplicate: duplicatePromptTemplateAction,
  remove: deletePromptTemplateAction,
  restore: restorePromptTemplateRevisionAction,
}
