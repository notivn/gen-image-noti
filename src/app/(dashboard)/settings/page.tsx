import { redirect } from "next/navigation"

/** /settings has no page of its own: the "Quản trị" breadcrumb lands on the first admin page. */
export default function SettingsIndex() {
  redirect("/settings/ai-accounts")
}
