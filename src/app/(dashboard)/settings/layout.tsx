import { requireAdmin } from "@/server/auth/session"

/**
 * Admin gate for every /settings/* page, OUTSIDE the pages' loading.tsx Suspense boundaries so staff get a real
 * HTTP 404 (inside a boundary the 404 UI would stream with status 200). Not a security boundary on its own: every
 * page and action re-checks the role.
 */
export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  await requireAdmin()
  return children
}
