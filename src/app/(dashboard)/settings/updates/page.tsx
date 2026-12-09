// Cập nhật hệ thống (/settings/updates, admin): running version, latest release known from the update-check job.
// Skeleton: the GitHub check and the one-tap update (update-system.md) come with the updates feature.
import type { Metadata } from "next"
import { CircleArrowUp02Icon } from "@hugeicons/core-free-icons"

import { EmptyState, PageHeader, RelativeTime, ToneBadge } from "@/components/app"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { updates as t } from "@/lib/i18n/vi/updates"
import { displayVersion } from "@/lib/version"
import { requireAdmin } from "@/server/auth/session"
import { getSetting } from "@/server/settings/app-settings"
import { getVersionBadge } from "@/server/updates/version-badge"

export const metadata: Metadata = { title: t.metaTitle }

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium tabular-nums">{children}</dd>
    </div>
  )
}

export default async function UpdatesPage() {
  const { user } = await requireAdmin()
  const [badge, state] = await Promise.all([
    getVersionBadge(user.role),
    getSetting("update_state"),
  ])
  return (
    <div className="flex w-full max-w-3xl flex-col gap-5">
      <PageHeader className="pb-0" title={t.title} description={t.description} />
      <Card>
        <CardHeader>
          <CardTitle>{t.versionCard.title}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="divide-y">
            <Row label={t.versionCard.running}>{displayVersion(badge.current)}</Row>
            <Row label={t.versionCard.latest}>
              {badge.latestKnown ? (
                <span className="flex items-center gap-2">
                  {displayVersion(badge.latestKnown)}
                  <ToneBadge tone={badge.latestVersion ? "warning" : "success"}>
                    {badge.latestVersion ? t.menu.badgeNew : t.menu.badgeUpToDate}
                  </ToneBadge>
                </span>
              ) : (
                <span className="text-muted-foreground">{t.menu.notChecked}</span>
              )}
            </Row>
            <Row label={t.versionCard.lastChecked}>
              {state.checkedAt ? (
                <RelativeTime value={state.checkedAt} />
              ) : (
                <span className="text-muted-foreground">{t.versionCard.neverChecked}</span>
              )}
            </Row>
          </dl>
        </CardContent>
      </Card>
      <Card className="py-0">
        <EmptyState
          icon={CircleArrowUp02Icon}
          title={t.empty.title}
          description={`${t.empty.description} ${t.versionCard.checkPending}`}
          action={
            <Button variant="brand" className="h-10 md:h-9" disabled>
              {t.versionCard.check}
            </Button>
          }
        />
      </Card>
    </div>
  )
}
