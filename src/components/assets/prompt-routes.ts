// Routes of the prompt template pages (Quản trị → Prompt mẫu, admins only). The old Kho tab and /assets/prompts/*
// redirect here.
export const PROMPTS_HREF = "/settings/prompts"
export const NEW_PROMPT_HREF = "/settings/prompts/new"

export function promptHref(id: string): string {
  return `${PROMPTS_HREF}/${id}`
}
