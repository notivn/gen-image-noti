// Tổng quan -> "Bắt đầu nhanh": the two ways to create images, each opening the studio in its mode, and a row to
// the Hướng dẫn page (/guide).
// Server-safe (no hooks). A Panel of link rows in the Tạo ảnh slot look (48px icon tile, name, one line, chevron);
// the whole row is the link.
import Link from "next/link"
import {
  AiMagicIcon,
  ArrowRight01Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

import { NAV_ICONS } from "@/components/app"
import { Panel } from "@/components/app/panel"
import { overview as t } from "@/lib/i18n/vi/overview"

const CARDS: {
  key: string
  href: string
  icon: IconSvgElement
  title: string
  description: string
  label: string
  /** the two studio modes get the brand tile; the guide row stays neutral */
  brandTile: boolean
}[] = [
  {
    key: "feedback",
    href: "/studio?mode=feedback",
    icon: AiMagicIcon,
    ...t.quickStart.feedback,
    label: t.quickStart.open(t.quickStart.feedback.title),
    brandTile: true,
  },
  {
    key: "compose",
    href: "/studio?mode=compose",
    icon: UserGroupIcon,
    ...t.quickStart.compose,
    label: t.quickStart.open(t.quickStart.compose.title),
    brandTile: true,
  },
  {
    key: "guide",
    href: "/guide",
    icon: NAV_ICONS.guide,
    ...t.quickStart.guide,
    label: t.quickStart.guide.title,
    brandTile: false,
  },
]

export function QuickStart({ className }: { className?: string }) {
  return (
    <Panel
      id="quick-start"
      title={t.quickStart.title}
      hint={t.quickStart.hint}
      className={className}
      bodyClassName="gap-2"
    >
      <ul className="flex flex-col gap-2">
        {CARDS.map((c) => (
          <li key={c.key}>
            <Link
              href={c.href}
              aria-label={c.label}
              className="group flex min-h-16 items-center gap-3 rounded-xl border bg-card px-3 py-2.5 transition-colors outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <span
                aria-hidden
                className={
                  c.brandTile
                    ? "flex size-12 shrink-0 items-center justify-center rounded-lg bg-brand-red/10 text-brand-ink"
                    : "flex size-12 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
                }
              >
                <HugeiconsIcon
                  icon={c.icon}
                  strokeWidth={2}
                  className="size-5"
                />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm leading-5 font-semibold">
                  {c.title}
                </span>
                <span className="line-clamp-2 text-xs leading-5 text-muted-foreground">
                  {c.description}
                </span>
              </span>
              <HugeiconsIcon
                icon={ArrowRight01Icon}
                strokeWidth={2}
                className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
