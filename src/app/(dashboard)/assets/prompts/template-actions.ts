// Server actions of the prompt template pages, bundled as the PromptTemplateActions prop of the client components.
import type { PromptTemplateActions } from "@/components/assets/types"
import {
  createPromptTemplateAction,
  deletePromptTemplateAction,
  duplicatePromptTemplateAction,
  restorePromptTemplateRevisionAction,
  setPromptTemplateActiveAction,
  updatePromptTemplateAction,
} from "@/server/actions/assets"

export const promptTemplateActions: PromptTemplateActions = {
  create: createPromptTemplateAction,
  update: updatePromptTemplateAction,
  setActive: setPromptTemplateActiveAction,
  duplicate: duplicatePromptTemplateAction,
  remove: deletePromptTemplateAction,
  restore: restorePromptTemplateRevisionAction,
}
