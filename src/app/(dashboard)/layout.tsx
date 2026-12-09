// Dashboard frame (vendored noti AppShell). Layouts are not a security boundary: every page / action re-checks.
// Adapted from Ads-Agent-Simple src/app/(dashboard)/layout.tsx (v0.19.0): version badge only (no notices,
// emergency stop, approvals or Telegram notice).
import { cookies } from "next/headers"

import { AppShell, AppVersionProvider } from "@/components/app"
import { signOutAction } from "@/server/actions/auth"
import { requireUser } from "@/server/auth/session"
import { getVersionBadge } from "@/server/updates/version-badge"

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const { user } = await requireUser()
  const version = await getVersionBadge(user.role)
  const sidebarState = (await cookies()).get("sidebar_state")?.value
  return (
    <AppVersionProvider value={version}>
      <AppShell
        user={{
          id: user.id,
          name: user.name || user.email,
          email: user.email,
          role: user.role,
          image: user.image ?? undefined,
        }}
        signOutAction={signOutAction}
        defaultSidebarOpen={sidebarState !== "false"}
      >
        {children}
      </AppShell>
    </AppVersionProvider>
  )
}
