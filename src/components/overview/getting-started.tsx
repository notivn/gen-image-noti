// Tổng quan -> "Chuẩn bị để tạo ảnh": shown until the first batch exists. Same order as Hướng dẫn (/guide, owner
// 2026-12-10): sample character first, background (optional, when the scene must match), then admins: AI account,
// prompt templates, logo (optional); everyone: first batch (staff get a note to wait for an admin when there is no AI
// account). Done steps are ticked; each open step has one action under its text (fits the narrow right
// column of Tổng quan). Server-safe.
import Link from "next/link"
import { CheckmarkCircle02Icon, CircleIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { ToneBadge } from "@/components/app"
import { Panel } from "@/components/app/panel"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { overview as tOverview } from "@/lib/i18n/vi/overview"

const t = tOverview.checklist

export interface GettingStartedState {
  isAdmin: boolean
  aiAccounts: number
  templates: number
  logos: number
  characters: number
  backgrounds: number
  batches: number
}

interface Step {
  key: keyof typeof t.steps
  done: boolean
  optional?: boolean
  href: string
}

export function gettingStartedSteps(s: GettingStartedState): Step[] {
  const look: Step[] = [
    {
      key: "character",
      done: s.characters > 0,
      href: "/assets?tab=characters",
    },
    {
      key: "background",
      done: s.backgrounds > 0,
      optional: true,
      href: "/assets?tab=backgrounds",
    },
  ]
  if (s.isAdmin)
    return [
      ...look,
      {
        key: "aiAccount",
        done: s.aiAccounts > 0,
        href: "/settings/ai-accounts",
      },
      { key: "prompt", done: s.templates > 0, href: "/settings/prompts" },
      {
        key: "logo",
        done: s.logos > 0,
        optional: true,
        href: "/assets/logos/new",
      },
      { key: "firstBatch", done: s.batches > 0, href: "/studio" },
    ]
  return [...look, { key: "firstBatch", done: s.batches > 0, href: "/studio" }]
}

export function GettingStarted({
  state,
  className,
}: {
  state: GettingStartedState
  className?: string
}) {
  const steps = gettingStartedSteps(state)
  const done = steps.filter((s) => s.done).length
  // the first open required step gets the filled (primary) action
  const next = steps.find((s) => !s.done && !s.optional)?.key
  return (
    <Panel
      id="getting-started"
      title={t.title}
      hint={t.description}
      className={className}
      bodyClassName="gap-3"
      footer={
        <Button
          variant="ghost"
          size="sm"
          className="-mx-2 h-10 md:h-8 pointer-coarse:h-10"
          asChild
        >
          <Link href="/guide">{t.guide}</Link>
        </Button>
      }
    >
      <div className="flex items-center gap-3">
        <Progress
          value={(done / steps.length) * 100}
          aria-label={t.progress(done, steps.length)}
          className="flex-1"
        />
        <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">
          {t.progress(done, steps.length)}
        </span>
      </div>
      {!state.isAdmin && state.aiAccounts === 0 && (
        <p className="rounded-xl bg-warning/12 px-3 py-2.5 text-sm text-warning-strong">
          {t.waitForAdmin}
        </p>
      )}
      <ol className="flex flex-col gap-2">
        {steps.map((s) => {
          const copy = t.steps[s.key]
          return (
            <li
              key={s.key}
              className={cn(
                "flex items-start gap-3 rounded-xl border px-3 py-2.5",
                s.done && "bg-muted/40"
              )}
            >
              <HugeiconsIcon
                icon={s.done ? CheckmarkCircle02Icon : CircleIcon}
                strokeWidth={2}
                className={cn(
                  "mt-0.5 size-5 shrink-0",
                  s.done ? "text-success" : "text-muted-foreground/60"
                )}
                aria-hidden
              />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="flex flex-wrap items-center gap-2 text-sm leading-5 font-semibold">
                  <span
                    className={cn(
                      s.done &&
                        "font-medium text-muted-foreground line-through decoration-muted-foreground/40"
                    )}
                  >
                    {copy.title}
                  </span>
                  {s.done ? (
                    <span className="sr-only">{t.done}</span>
                  ) : (
                    s.optional && (
                      <ToneBadge tone="neutral">{t.optional}</ToneBadge>
                    )
                  )}
                </p>
                <p className="text-xs leading-5 text-muted-foreground">
                  {copy.description}
                </p>
                {!s.done && (
                  <Button
                    variant={s.key === next ? "default" : "outline"}
                    size="sm"
                    className="mt-1.5 h-10 self-start md:h-8 pointer-coarse:h-10"
                    asChild
                  >
                    <Link href={s.href}>{copy.action}</Link>
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </Panel>
  )
}
