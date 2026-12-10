// /assets/prompts moved to Quản trị → Prompt mẫu (/settings/prompts). Old links: admins land on the new page, staff
// (who no longer have a prompt page) on Kho.
import { redirect } from "next/navigation"

import { PROMPTS_HREF } from "@/components/assets/prompt-routes"
import { requireUser } from "@/server/auth/session"

export default async function OldPromptsIndex() {
  const { user } = await requireUser()
  redirect(user.role === "admin" ? PROMPTS_HREF : "/assets")
}
