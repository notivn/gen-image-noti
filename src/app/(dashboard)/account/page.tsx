// /account - every signed-in user: profile, password, 2FA, sessions, own activity.
// Ported from Ads-Agent-Simple src/app/(dashboard)/account/page.tsx (v0.19.0) without Zalo / notifications.
import type { Metadata } from "next"

import { PageHeader } from "@/components/app"
import { Panel } from "@/components/app/panel"
import { account as tAccount } from "@/lib/i18n/vi/account"
import {
  changePasswordAction,
  disableTwoFactorAction,
  regenerateBackupCodesAction,
  revokeMySessionAction,
  revokeOtherSessionsAction,
  updateProfileAction,
} from "@/server/actions/account"
import { requireUser } from "@/server/auth/session"
import { readTwoFactorPolicy } from "@/server/auth/two-factor-policy"
import {
  describeUserAgent,
  listMyActivity,
  listSessionsOf,
} from "@/server/services/users"

import { ChangePasswordForm } from "../../(auth)/security/change-password/change-password-form"
import { ActivityCard, type ActivityItem } from "./activity-card"
import { ProfileForm } from "./profile-form"
import { SessionsCard } from "./sessions-card"
import { TwoFactorCard } from "./two-factor-card"

export const metadata: Metadata = { title: tAccount.metaTitle }

export default async function AccountPage() {
  const s = await requireUser()
  const { user } = s
  const [sessions, activityPage, policy] = await Promise.all([
    listSessionsOf(s, user.id),
    listMyActivity({ id: user.id }, { limit: 20 }),
    readTwoFactorPolicy(),
  ])
  const activity: ActivityItem[] = activityPage.rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt.toISOString(),
    action: r.action,
    status: r.status === "failure" ? "failure" : "success",
    ip: r.ip,
    device: r.userAgent ? describeUserAgent(r.userAgent) : null,
  }))

  // Tạo ảnh look: every card a Panel with a header strip, columns that fill the width.
  // Phones: one column (profile -> 2FA -> password -> sessions -> activity); the wrappers are `display: contents`
  // below lg so `order-*` can interleave their cards.
  // lg: main column (profile, sessions, then activity) + side column (2FA, password).
  // xl+: three columns - profile + sessions | activity (scrolls inside its panel) | 2FA + password.
  return (
    <div className="flex w-full flex-col">
      <PageHeader title={tAccount.title} description={tAccount.description} />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_24rem]">
        <div className="contents lg:col-start-1 lg:row-start-1 lg:flex lg:min-w-0 lg:flex-col lg:gap-5">
          <Panel
            className="order-1 lg:order-none"
            title={tAccount.profile.title}
            hint={tAccount.profile.description}
          >
            <ProfileForm
              name={user.name}
              email={user.email}
              role={user.role === "admin" ? "admin" : "staff"}
              action={updateProfileAction}
            />
          </Panel>
          <div className="order-4 min-w-0 lg:order-none">
            <SessionsCard
              sessions={sessions}
              revokeOne={revokeMySessionAction}
              revokeOthers={revokeOtherSessionsAction}
            />
          </div>
        </div>

        <div className="order-5 min-w-0 lg:order-none lg:col-start-1 lg:row-start-2 xl:col-start-2 xl:row-start-1">
          <ActivityCard items={activity} />
        </div>

        <div className="contents lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:flex lg:min-w-0 lg:flex-col lg:gap-5 xl:col-start-3 xl:row-span-1">
          <div className="order-2 min-w-0 lg:order-none">
            <TwoFactorCard
              email={user.email}
              enabled={user.twoFactorEnabled}
              requiredForAdmin={user.role === "admin" && policy.admin}
              requiredForAll={policy.all}
              recommended={user.role === "admin"}
              regenerate={regenerateBackupCodesAction}
              disable={disableTwoFactorAction}
            />
          </div>
          <Panel
            className="order-3 lg:order-none"
            title={tAccount.password.title}
            hint={tAccount.password.description}
          >
            <ChangePasswordForm
              action={changePasswordAction}
              idPrefix="account-pw"
              withCode={user.twoFactorEnabled}
            />
          </Panel>
        </div>
      </div>
    </div>
  )
}
