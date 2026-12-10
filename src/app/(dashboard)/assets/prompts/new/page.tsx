// /assets/prompts/new moved to /settings/prompts/new (admins); staff land on Kho.
import { redirect } from "next/navigation"

import { NEW_PROMPT_HREF } from "@/components/assets/prompt-routes"
import { requireUser } from "@/server/auth/session"

export default async function OldNewPromptTemplate() {
  const { user } = await requireUser()
  redirect(user.role === "admin" ? NEW_PROMPT_HREF : "/assets")
}
