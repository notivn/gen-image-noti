// Hướng dẫn (/guide) building blocks in the Tạo ảnh look: one Panel per step (number tile, status badge, "Cách làm"
// next to "Vì sao nên làm" + "Mẹo" on wide screens, status line + action in the footer strip), the progress list of
// the right column (anchor links to the steps), the admin panel and the FAQ. Server-safe (the FAQ accordion is a
// client component rendered from here).
import Link from "next/link"
import {
  AiMagicIcon,
  Album01Icon,
  CheckmarkCircle02Icon,
  CircleIcon,
  CopyrightIcon,
  StarIcon,
  Store01Icon,
  UserSquareIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import { cn } from "cn"

import { NAV_ICONS, ToneBadge, type NavIconKey } from "@/components/app"
import { Panel } from "@/components/app/panel"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { guide as t, type GuideStepKey } from "@/lib/i18n/vi/guide"

import type { GuideStep } from "./guide-steps"

const STEP_ICONS: Record<GuideStepKey, IconSvgElement> = {
  character: UserSquareIcon,
  background: Store01Icon,
  prompt: StarIcon,
  studio: AiMagicIcon,
  library: Album01Icon,
  logo: CopyrightIcon,
}

export function stepStatus(step: GuideStep): string {
  const c = t.steps[step.key]
  return step.done ? c.done(step.count) : c.todo
}

function StepBadge({ step, isNext }: { step: GuideStep; isNext: boolean }) {
  if (step.done) return <ToneBadge tone="success">{t.labels.done}</ToneBadge>
  if (isNext)
    return (
      <ToneBadge tone="info">
        {step.key === "character" ? t.labels.first : t.labels.next}
      </ToneBadge>
    )
  if (step.optional)
    return <ToneBadge tone="neutral">{t.labels.optional}</ToneBadge>
  return <ToneBadge tone="neutral">{t.labels.todo}</ToneBadge>
}

/** One step of the guide. The first step (sample character) is emphasised while it is open. */
export function GuideStepPanel({
  step,
  isNext,
  isAdmin,
}: {
  step: GuideStep
  isNext: boolean
  isAdmin: boolean
}) {
  const c = t.steps[step.key]
  const tips: string[] = [...c.tips]
  if (step.key === "prompt" && isAdmin) tips.push(t.steps.prompt.adminTip)
  const action =
    step.key === "logo" && isAdmin ? t.steps.logo.adminAction : c.action
  return (
    <Panel
      id={`step-${step.key}`}
      title={
        <>
          <span className="sr-only">{t.labels.stepNumber(step.n)}: </span>
          {c.title}
        </>
      }
      hint={c.hint}
      icon={
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-lg text-sm font-semibold tabular-nums",
            isNext ? "bg-brand-red/10 text-brand-ink" : "text-foreground"
          )}
        >
          {step.n}
        </span>
      }
      aside={<StepBadge step={step} isNext={isNext} />}
      className={cn(isNext && "ring-2 ring-brand-red/25")}
      footer={
        <>
          <p className="flex min-w-0 flex-1 basis-56 items-center gap-1.5 text-[13px] text-muted-foreground">
            <HugeiconsIcon
              icon={step.done ? CheckmarkCircle02Icon : CircleIcon}
              strokeWidth={2}
              aria-hidden
              className={cn(
                "size-4 shrink-0",
                step.done ? "text-success" : "text-muted-foreground/60"
              )}
            />
            {stepStatus(step)}
          </p>
          <div className="flex flex-wrap gap-2 max-sm:w-full">
            {step.key === "prompt" && isAdmin && (
              <Button
                variant="ghost"
                className="h-10 max-sm:flex-1 md:h-9"
                asChild
              >
                <Link href="/settings/prompts">
                  {t.steps.prompt.adminAction}
                </Link>
              </Button>
            )}
            <Button
              variant="outline"
              className="h-10 max-sm:flex-1 md:h-9"
              asChild
            >
              <Link href={step.href}>
                <HugeiconsIcon
                  icon={STEP_ICONS[step.key]}
                  strokeWidth={2}
                  data-icon="inline-start"
                  aria-hidden
                />
                {action}
              </Link>
            </Button>
          </div>
        </>
      }
    >
      {step.key === "character" && (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">
            {t.angles.label}
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {t.angles.items.map((a) => (
              <li
                key={a}
                className="rounded-full border bg-muted/40 px-2.5 py-1 text-xs"
              >
                {a}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] xl:gap-8">
        <section aria-labelledby={`step-${step.key}-how`}>
          <h3
            id={`step-${step.key}-how`}
            className="text-sm leading-5 font-semibold"
          >
            {t.labels.how}
          </h3>
          <ol className="mt-2 flex flex-col gap-2.5">
            {c.how.map((line, i) => (
              <li key={line} className="flex gap-2.5 text-sm leading-6">
                <span
                  aria-hidden
                  className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground tabular-nums"
                >
                  {i + 1}
                </span>
                <span className="min-w-0 text-pretty">{line}</span>
              </li>
            ))}
          </ol>
        </section>
        <div className="flex flex-col gap-4">
          <section aria-labelledby={`step-${step.key}-why`}>
            <h3
              id={`step-${step.key}-why`}
              className="text-sm leading-5 font-semibold"
            >
              {t.labels.why}
            </h3>
            <p className="mt-1.5 text-sm leading-6 text-pretty text-muted-foreground">
              {c.why}
            </p>
          </section>
          <section aria-labelledby={`step-${step.key}-tips`}>
            <h3
              id={`step-${step.key}-tips`}
              className="text-sm leading-5 font-semibold"
            >
              {t.labels.tips}
            </h3>
            <ul className="mt-1.5 flex list-disc flex-col gap-1.5 pl-5 text-sm leading-6 text-muted-foreground marker:text-muted-foreground/60">
              {tips.map((tip) => (
                <li key={tip} className="text-pretty">
                  {tip}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </Panel>
  )
}

/** Right column: progress bar + one anchor row per step (+ admin, FAQ). */
export function GuideProgressList({
  steps,
  next,
  isAdmin,
}: {
  steps: GuideStep[]
  next: GuideStep | null
  isAdmin: boolean
}) {
  const done = steps.filter((s) => s.done).length
  const row =
    "flex min-h-11 items-center gap-2.5 rounded-xl px-2.5 py-2 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50"
  return (
    <>
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <Progress
            value={(done / steps.length) * 100}
            aria-label={t.progress.count(done, steps.length)}
            className="flex-1"
          />
          <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">
            {t.progress.count(done, steps.length)}
          </span>
        </div>
        <p className="text-[13px] text-pretty text-muted-foreground">
          {next
            ? t.progress.nextLine(t.steps[next.key].title)
            : t.progress.allDone}
        </p>
      </div>
      <nav aria-label={t.progress.label}>
        <ol className="-mx-2.5 flex flex-col gap-0.5">
          {steps.map((s) => (
            <li key={s.key}>
              <a
                href={`#step-${s.key}`}
                className={cn(
                  row,
                  next?.key === s.key && "bg-brand-red/[0.06]"
                )}
                aria-label={t.progress.jump(
                  `${t.labels.stepNumber(s.n)}. ${t.steps[s.key].title}`,
                  s.done ? t.labels.done : stepStatus(s)
                )}
              >
                <HugeiconsIcon
                  icon={s.done ? CheckmarkCircle02Icon : CircleIcon}
                  strokeWidth={2}
                  aria-hidden
                  className={cn(
                    "size-5 shrink-0",
                    s.done ? "text-success" : "text-muted-foreground/50"
                  )}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    className={cn(
                      "truncate text-sm leading-5 font-medium",
                      s.done && "text-muted-foreground"
                    )}
                  >
                    {s.n}. {t.steps[s.key].title}
                  </span>
                  <span className="truncate text-xs leading-4 text-muted-foreground">
                    {s.optional && !s.done
                      ? `${t.labels.optional} · ${stepStatus(s)}`
                      : stepStatus(s)}
                  </span>
                </span>
              </a>
            </li>
          ))}
          <li aria-hidden className="my-1 border-t" />
          {isAdmin && (
            <li>
              <a href="#guide-admin" className={cn(row, "text-sm font-medium")}>
                {t.progress.adminLink}
              </a>
            </li>
          )}
          <li>
            <a href="#guide-faq" className={cn(row, "text-sm font-medium")}>
              {t.progress.faqLink}
            </a>
          </li>
        </ol>
      </nav>
    </>
  )
}

const ADMIN_ITEMS: {
  key: keyof typeof t.admin.items
  icon: NavIconKey
  href: string
}[] = [
  { key: "aiAccounts", icon: "aiAccounts", href: "/settings/ai-accounts" },
  { key: "prompts", icon: "prompts", href: "/settings/prompts" },
  {
    key: "imageProcessing",
    icon: "imageProcessing",
    href: "/settings/image-processing",
  },
  { key: "users", icon: "users", href: "/settings/users" },
  { key: "updates", icon: "updates", href: "/settings/updates" },
]

/** Admin-only links to the Quản trị pages, each with one sentence. */
export function GuideAdminPanel() {
  return (
    <Panel
      id="guide-admin"
      title={t.admin.title}
      hint={t.admin.hint}
      bodyClassName="gap-3"
    >
      <ul className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
        {ADMIN_ITEMS.map((item) => {
          const copy = t.admin.items[item.key]
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-label={t.admin.open(copy.title)}
                className="group flex h-full min-h-16 items-start gap-3 rounded-xl border bg-card px-3 py-2.5 transition-colors outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <span
                  aria-hidden
                  className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
                >
                  <HugeiconsIcon
                    icon={NAV_ICONS[item.icon]}
                    strokeWidth={2}
                    className="size-5"
                  />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm leading-5 font-semibold">
                    {copy.title}
                  </span>
                  <span className="text-xs leading-5 text-pretty text-muted-foreground">
                    {copy.body}
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="text-xs leading-5 text-muted-foreground">
        {t.admin.honesty}
      </p>
    </Panel>
  )
}

export function GuideFaqPanel() {
  return (
    <Panel
      id="guide-faq"
      title={t.faq.title}
      hint={t.faq.hint}
      bodyClassName="gap-0 p-0 lg:p-0"
    >
      <Accordion type="single" collapsible className="rounded-none border-0">
        {t.faq.items.map((item, i) => (
          <AccordionItem key={item.q} value={`faq-${i}`}>
            <AccordionTrigger className="min-h-12 px-4 hover:no-underline lg:px-5">
              {item.q}
            </AccordionTrigger>
            <AccordionContent className="leading-6 text-pretty text-muted-foreground lg:px-1">
              {item.a}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </Panel>
  )
}
