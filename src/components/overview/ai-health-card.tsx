// Tổng quan -> "Tài khoản AI" (admins): how many accounts run, which ones need attention (usage limit, re-login,
// blocked), images today. Server-safe; data comes from listAiAccounts (no secrets, only hints). A Panel (Tạo ảnh
// look): header strip with the summary, account rows, a footer link to the management page.
import Link from "next/link"
import {
  Alert02Icon,
  ArrowRight01Icon,
  CheckmarkCircle02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { StatusBadge } from "@/components/app"
import { Panel } from "@/components/app/panel"
import { Button } from "@/components/ui/button"
import { overview as t } from "@/lib/i18n/vi/overview"
import type { AiAccountCard } from "@/server/services/ai-accounts"

const SHOWN = 5

const hhmm = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
})

/** attention first (problem accounts), then the running ones */
function rank(a: AiAccountCard): number {
  if (!a.enabled) return 3
  if (a.status === "active") return 2
  return a.status === "usage_limited" ? 1 : 0
}

export function AiHealthCard({
  accounts,
  className,
}: {
  accounts: AiAccountCard[]
  className?: string
}) {
  const enabled = accounts.filter((a) => a.enabled)
  const running = enabled.filter((a) => a.status === "active")
  const attention = enabled.filter((a) => a.status !== "active")
  const sorted = [...accounts].sort(
    (a, b) => rank(a) - rank(b) || a.priority - b.priority
  )
  return (
    <Panel
      id="ai-health"
      title={t.aiHealth.title}
      hint={
        accounts.length === 0
          ? t.aiHealth.description
          : t.aiHealth.summary(running.length, accounts.length)
      }
      className={className}
      bodyClassName="gap-3"
      footer={
        accounts.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="-mx-2 h-10 justify-between md:h-8"
            asChild
          >
            <Link href="/settings/ai-accounts">
              {t.aiHealth.manage}
              <HugeiconsIcon
                icon={ArrowRight01Icon}
                strokeWidth={2}
                data-icon="inline-end"
                aria-hidden
              />
            </Link>
          </Button>
        )
      }
    >
      {accounts.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed px-4 py-4">
          <p className="text-sm text-muted-foreground">{t.aiHealth.none}</p>
          <Button variant="outline" className="h-10" asChild>
            <Link href="/settings/ai-accounts">{t.aiHealth.add}</Link>
          </Button>
        </div>
      ) : (
        <>
          <p
            className={cn(
              "flex items-center gap-2 text-sm font-medium",
              attention.length > 0
                ? "text-warning-strong"
                : "text-success-strong"
            )}
          >
            <HugeiconsIcon
              icon={attention.length > 0 ? Alert02Icon : CheckmarkCircle02Icon}
              strokeWidth={2}
              className="size-4"
              aria-hidden
            />
            {attention.length > 0
              ? t.aiHealth.needsAttention(attention.length)
              : t.aiHealth.allGood}
          </p>
          <ul className="flex flex-col gap-2">
            {sorted.slice(0, SHOWN).map((a) => (
              <li
                key={a.id}
                className="flex min-h-14 items-center gap-3 rounded-xl border px-3 py-2"
              >
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm leading-5 font-semibold">
                    {a.label}
                  </span>
                  <span className="truncate text-xs leading-5 text-muted-foreground tabular-nums">
                    {t.aiHealth.providers[a.provider]}
                    {" · "}
                    {a.status === "usage_limited" && a.limitedUntil
                      ? t.aiHealth.limitedUntil(
                          hhmm.format(new Date(a.limitedUntil))
                        )
                      : t.aiHealth.imagesToday(a.imagesToday)}
                  </span>
                </div>
                <StatusBadge
                  kind="aiAccount"
                  status={a.enabled ? a.status : "disabled"}
                />
              </li>
            ))}
          </ul>
          {accounts.length > SHOWN && (
            <p className="text-[13px] text-muted-foreground">
              {t.aiHealth.more(accounts.length - SHOWN)}
            </p>
          )}
        </>
      )}
    </Panel>
  )
}
