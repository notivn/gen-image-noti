// /settings/users - admin only: list users, add staff with a temp password, change role, reset password / 2FA,
// ban / unban. Ported from Ads-Agent-Simple src/app/(dashboard)/users/page.tsx (v0.19.0), trimmed.
import type { Metadata } from "next"

import { PageHeader } from "@/components/app"
import { users as tUsers } from "@/lib/i18n/vi/users"
import {
  changeUserRoleAction,
  createUserAction,
  resetUserPasswordAction,
  resetUserTwoFactorAction,
  setUserBannedAction,
} from "@/server/actions/users"
import { sessionFreshUntil } from "@/server/auth/reauth"
import { requireAdmin } from "@/server/auth/session"
import { listUsers } from "@/server/services/users"

import { CreateUserDialog } from "./create-user-dialog"
import { UsersTable } from "./users-table"

export const metadata: Metadata = { title: tUsers.metaTitle }

/** Admin only (staff get 404 from requireAdmin). Every action re-checks the role server-side. */
export default async function UsersPage() {
  const s = await requireAdmin()
  const { user } = s
  // freshness only spares the password prompt in the UI; every action re-checks it server-side
  const [users, reauthFreshUntil] = await Promise.all([
    listUsers(s),
    sessionFreshUntil(s),
  ])
  return (
    <div className="flex w-full flex-col">
      <PageHeader
        title={tUsers.title}
        description={tUsers.description}
        primaryAction={
          <CreateUserDialog
            action={createUserAction}
            actorTwoFactor={user.twoFactorEnabled}
          />
        }
      />
      <UsersTable
        users={users}
        currentUserId={user.id}
        actorTwoFactor={user.twoFactorEnabled}
        reauthFreshUntil={reauthFreshUntil}
        actions={{
          create: createUserAction,
          changeRole: changeUserRoleAction,
          resetPassword: resetUserPasswordAction,
          reset2fa: resetUserTwoFactorAction,
          setBanned: setUserBannedAction,
        }}
      />
    </div>
  )
}
