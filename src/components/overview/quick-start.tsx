// Tổng quan -> "Bắt đầu nhanh": the two ways to create images, each opening the studio in its mode.
// Server-safe (no hooks); big tappable cards on phones, side by side from `sm`.
import Link from "next/link"
import {
  AiMagicIcon,
  ArrowRight01Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

import { overview as t } from "@/lib/i18n/vi/overview"

const CARDS: {
  mode: "feedback" | "compose"
  icon: IconSvgElement
  title: string
  description: string
}[] = [
  { mode: "feedback", icon: AiMagicIcon, ...t.quickStart.feedback },
  { mode: "compose", icon: UserGroupIcon, ...t.quickStart.compose },
]

export function QuickStart() {
  return (
    <section
      aria-labelledby="quick-start-title"
      className="flex flex-col gap-3"
    >
      <h2 id="quick-start-title" className="text-base font-semibold">
        {t.quickStart.title}
      </h2>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {CARDS.map((c) => (
          <li key={c.mode}>
            <Link
              href={`/studio?mode=${c.mode}`}
              aria-label={t.quickStart.open(c.title)}
              className="group flex h-full min-h-20 items-center gap-4 rounded-2xl bg-card px-4 py-4 ring-1 ring-foreground/10 transition-colors hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none lg:px-5"
            >
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-red/10 text-brand-ink">
                <HugeiconsIcon
                  icon={c.icon}
                  strokeWidth={2}
                  className="size-6"
                  aria-hidden
                />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[15px] leading-6 font-semibold">
                  {c.title}
                </span>
                <span className="text-[13px] leading-5 text-muted-foreground">
                  {c.description}
                </span>
              </span>
              <HugeiconsIcon
                icon={ArrowRight01Icon}
                strokeWidth={2}
                className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
