// Tổng quan (/): "Tạo ảnh mới", today's numbers, a getting-started checklist until the first batch, quick-start cards
// (Feedback / Ghép UGC), recent batches (running ones show progress); admins also see the AI account health card.
// The update banner is mounted by the app shell (not here).
import type { Metadata } from "next"
import Link from "next/link"
import { AiMagicIcon, Album01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { EmptyState, PageHeader } from "@/components/app"
import { BatchCard, BatchGrid } from "@/components/library/batch-card"
import { AiHealthCard } from "@/components/overview/ai-health-card"
import {
  GettingStarted,
  gettingStartedSteps,
} from "@/components/overview/getting-started"
import { QuickStart } from "@/components/overview/quick-start"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { overview as t } from "@/lib/i18n/vi/overview"
import { requireUser } from "@/server/auth/session"
import { ensurePromptTemplatesSeeded } from "@/server/seed/prompt-templates"
import { listAiAccounts } from "@/server/services/ai-accounts"
import { khoCounts } from "@/server/services/asset-library"
import { listBatches, overviewStats } from "@/server/services/library"

export const metadata: Metadata = { title: t.metaTitle }

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card className="h-full gap-1 py-4">
      <CardContent className="flex flex-col gap-1 px-4">
        <span className="text-[13px] leading-5 text-muted-foreground">
          {label}
        </span>
        <span className="text-2xl leading-8 font-semibold tabular-nums">
          {value}
        </span>
      </CardContent>
    </Card>
  )
}

export default async function OverviewPage() {
  const { user } = await requireUser()
  const isAdmin = user.role === "admin"
  // a fresh install shows starter prompt templates in the checklist and the studio
  await ensurePromptTemplatesSeeded()
  const [stats, recent, counts, accounts] = await Promise.all([
    overviewStats(user),
    listBatches(user, { limit: 6 }),
    khoCounts(),
    isAdmin ? listAiAccounts() : Promise.resolve(null),
  ])
  const showAiStat = isAdmin && stats.activeAiAccounts !== null
  const checklist = {
    isAdmin,
    aiAccounts: counts.aiAccounts,
    templates: counts.templates,
    logos: counts.logos,
    characters: counts.characters,
    batches: recent.length,
  }
  // until the first batch (or while a required step is open)
  const showChecklist = gettingStartedSteps(checklist).some(
    (s) => !s.done && !s.optional
  )
  return (
    <div className="flex w-full flex-col gap-6">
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

      <section
        aria-label={t.stats.label}
        className={
          showAiStat
            ? "grid grid-cols-2 gap-3 lg:grid-cols-4"
            : "grid grid-cols-3 gap-3"
        }
      >
        <Stat label={t.stats.batchesToday} value={stats.batchesToday} />
        <Stat label={t.stats.imagesToday} value={stats.imagesToday} />
        <Stat label={t.stats.running} value={stats.running} />
        {showAiStat && stats.activeAiAccounts !== null && (
          <Link
            href="/settings/ai-accounts"
            className="rounded-2xl focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            aria-label={`${t.stats.aiAccounts}: ${stats.activeAiAccounts}. ${t.aiHealth.manage}`}
          >
            <Stat label={t.stats.aiAccounts} value={stats.activeAiAccounts} />
          </Link>
        )}
      </section>

      <div
        className={
          accounts
            ? "grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]"
            : "flex flex-col gap-6"
        }
      >
        <div className="flex min-w-0 flex-col gap-6">
          {showChecklist && <GettingStarted state={checklist} />}
          <QuickStart />
          <section
            className="flex flex-col gap-3"
            aria-labelledby="recent-title"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="recent-title" className="text-base font-semibold">
                {t.recent.title}
              </h2>
              {recent.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-10 md:h-8"
                  asChild
                >
                  <Link href="/library">{t.recent.viewAll}</Link>
                </Button>
              )}
            </div>
            {recent.length === 0 ? (
              <Card className="py-0">
                <EmptyState
                  icon={Album01Icon}
                  title={t.recent.emptyTitle}
                  description={t.recent.emptyDescription}
                  action={
                    <Button variant="outline" className="h-10" asChild>
                      <Link href="/studio">{t.recent.emptyAction}</Link>
                    </Button>
                  }
                />
              </Card>
            ) : (
              <BatchGrid label={t.recent.title}>
                {recent.map((b) => (
                  <li key={b.id}>
                    <BatchCard batch={b} showOwner={isAdmin} />
                  </li>
                ))}
              </BatchGrid>
            )}
          </section>
        </div>
        {accounts && (
          <aside className="flex min-w-0 flex-col gap-6">
            <AiHealthCard accounts={accounts} />
          </aside>
        )}
      </div>
    </div>
  )
}
