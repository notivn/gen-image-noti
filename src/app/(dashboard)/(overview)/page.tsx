// Tổng quan (/): "Tạo ảnh mới" (the one primary call to action), today's numbers (one panel, cells split by
// hairlines), a getting-started checklist until the first batch - OR, once the user is set up, quick-start rows
// (Feedback / Ghép UGC) - and recent batches (running ones show progress); admins also see the AI account health
// panel. Panels in the Tạo ảnh look (header strip). The update banner is mounted by the app shell (not here).
import type { Metadata } from "next"
import Link from "next/link"
import { AiMagicIcon, Album01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { EmptyState, PageHeader } from "@/components/app"
import { Panel } from "@/components/app/panel"
import { BatchCard, BatchGrid } from "@/components/library/batch-card"
import { AiHealthCard } from "@/components/overview/ai-health-card"
import {
  GettingStarted,
  gettingStartedSteps,
} from "@/components/overview/getting-started"
import { QuickStart } from "@/components/overview/quick-start"
import { Button } from "@/components/ui/button"
import { overview as t } from "@/lib/i18n/vi/overview"
import { retryFailedAction } from "@/server/actions/library"
import { requireUser } from "@/server/auth/session"
import { env } from "@/server/env"
import { ensureAllPromptTemplatesSeeded } from "@/server/seed/prompt-library-seed"
import { listAiAccounts } from "@/server/services/ai-accounts"
import { guideProgress } from "@/server/services/guide-progress"
import { listBatches, overviewStats } from "@/server/services/library"

export const metadata: Metadata = { title: t.metaTitle }

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <span className="flex h-full flex-col gap-0.5 bg-card px-4 py-3 lg:px-5">
      <span className="text-[13px] leading-5 text-muted-foreground">
        {label}
      </span>
      <span className="text-2xl leading-8 font-semibold tabular-nums">
        {value}
      </span>
    </span>
  )
}

export default async function OverviewPage() {
  const { user } = await requireUser()
  const isAdmin = user.role === "admin"
  // a fresh install shows starter prompt templates in the checklist and the studio
  await ensureAllPromptTemplatesSeeded()
  const [stats, recent, counts, accounts] = await Promise.all([
    overviewStats(user),
    listBatches(user, { limit: 8 }),
    guideProgress(user),
    isAdmin ? listAiAccounts() : Promise.resolve(null),
  ])
  const showAiStat = isAdmin && stats.activeAiAccounts !== null
  const checklist = {
    isAdmin,
    aiAccounts: counts.aiAccounts,
    templates: counts.templates,
    logos: counts.logos,
    characters: counts.characters,
    backgrounds: counts.backgrounds,
    batches: recent.length,
  }
  // until the first batch (or while a required step is open)
  const showChecklist = gettingStartedSteps(checklist).some(
    (s) => !s.done && !s.optional
  )
  return (
    // Tạo ảnh layout: a main column (today's numbers, recent batches) and a right column (~20rem: quick start or the
    // checklist, AI accounts), both as tall as the screen on lg+ (the last panel of each column grows). Phones: one
    // column in reading order (numbers, quick start, recent, AI accounts) via `contents` + order.
    <div className="flex w-full flex-col gap-4 md:gap-5 lg:flex-1">
      <PageHeader
        className="pb-0"
        title={t.greeting(user.name || user.email)}
        description={t.description}
        primaryAction={
          <Button variant="brand" className="h-10 md:h-9" asChild>
            <Link href="/studio">
              <HugeiconsIcon
                icon={AiMagicIcon}
                strokeWidth={2}
                data-icon="inline-start"
                aria-hidden
              />
              {t.newBatch}
            </Link>
          </Button>
        }
      />

      <div className="flex flex-col gap-4 lg:grid lg:flex-1 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-stretch lg:gap-5 2xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex min-w-0 flex-col gap-4 max-lg:contents lg:gap-5">
          {/* the 1px gap over a border-colored background draws the dividers between the cells */}
          <Panel
            id="overview-stats"
            title={t.stats.title}
            className="order-1"
            bodyClassName="gap-0 p-0 lg:p-0"
          >
            <div
              className={
                showAiStat
                  ? "grid grid-cols-2 gap-px bg-border sm:grid-cols-4"
                  : "grid grid-cols-3 gap-px bg-border"
              }
            >
              <Stat label={t.stats.batchesToday} value={stats.batchesToday} />
              <Stat label={t.stats.imagesToday} value={stats.imagesToday} />
              <Stat label={t.stats.running} value={stats.running} />
              {showAiStat && stats.activeAiAccounts !== null && (
                <Link
                  href="/settings/ai-accounts"
                  className="focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset [&>span]:transition-colors [&>span]:hover:bg-muted/40"
                  aria-label={`${t.stats.aiAccounts}: ${stats.activeAiAccounts}. ${t.aiHealth.manage}`}
                >
                  <Stat
                    label={t.stats.aiAccounts}
                    value={stats.activeAiAccounts}
                  />
                </Link>
              )}
            </div>
          </Panel>

          <Panel
            id="recent"
            title={t.recent.title}
            hint={recent.length > 0 ? t.recent.hint : undefined}
            className="order-3 lg:flex-1"
            aside={
              recent.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-10 md:h-8"
                  asChild
                >
                  <Link href="/library">{t.recent.viewAll}</Link>
                </Button>
              )
            }
          >
            {recent.length === 0 ? (
              <EmptyState
                icon={Album01Icon}
                title={t.recent.emptyTitle}
                description={t.recent.emptyDescription}
                // no third "go to Tạo ảnh" button: the header and the checklist / quick start already offer it
              />
            ) : (
              <BatchGrid label={t.recent.title}>
                {recent.map((b) => (
                  <li key={b.id}>
                    <BatchCard
                      batch={b}
                      showOwner={isAdmin}
                      retryFailed={retryFailedAction}
                      timeZone={env().APP_TIMEZONE}
                    />
                  </li>
                ))}
              </BatchGrid>
            )}
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-4 max-lg:contents lg:gap-5 lg:[&>*:last-child]:flex-1">
          {/* new users follow the checklist (its last step opens Tạo ảnh); set-up users get the mode shortcuts */}
          {showChecklist ? (
            <GettingStarted state={checklist} className="order-2" />
          ) : (
            <QuickStart className="order-2" />
          )}
          {accounts && <AiHealthCard accounts={accounts} className="order-4" />}
        </div>
      </div>
    </div>
  )
}
