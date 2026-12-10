// /assets/prompts/[id] moved to /settings/prompts/[id] (admins); staff land on Kho.
import { redirect } from "next/navigation"

import { promptHref } from "@/components/assets/prompt-routes"
import { requireUser } from "@/server/auth/session"

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function OldPromptTemplate({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { user } = await requireUser()
  const { id } = await params
  if (user.role !== "admin") redirect("/assets")
  redirect(UUID_RE.test(id) ? promptHref(id) : "/settings/prompts")
}
