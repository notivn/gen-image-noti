// Tổng quan -> "Tài khoản AI" (admins): how many accounts run, which ones need attention (usage limit, re-login,
// blocked), images today. Server-safe; data comes from listAiAccounts (no secrets, only hints).
import Link from "next/link"
import { Alert02Icon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { StatusBadge } from "@/components/app"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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

export function AiHealthCard({ accounts }: { accounts: AiAccountCard[] }) {
  const enabled = accounts.filter((a) => a.enabled)
  const running = enabled.filter((a) => a.status === "active")
  const attention = enabled.filter((a) => a.status !== "active")
  const sorted = [...accounts].sort(
    (a, b) => rank(a) - rank(b) || a.priority - b.priority
  )
  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>{t.aiHealth.title}</CardTitle>
        <CardDescription>
          {accounts.length === 0
            ? t.aiHealth.description
            : t.aiHealth.summary(running.length, accounts.length)}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" className="h-10 md:h-8" asChild>
            <Link href="/settings/ai-accounts">{t.aiHealth.manage}</Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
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
              className={
                attention.length > 0
                  ? "flex items-center gap-2 text-sm font-medium text-warning-strong"
                  : "flex items-center gap-2 text-sm font-medium text-success-strong"
              }
            >
              <HugeiconsIcon
                icon={
                  attention.length > 0 ? Alert02Icon : CheckmarkCircle02Icon
                }
                strokeWidth={2}
                className="size-4"
                aria-hidden
              />
              {attention.length > 0
                ? t.aiHealth.needsAttention(attention.length)
                : t.aiHealth.allGood}
            </p>
            <ul className="flex flex-col divide-y rounded-xl border">
              {sorted.slice(0, SHOWN).map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">
                      {a.label}
                    </span>
                    <span className="truncate text-[13px] text-muted-foreground tabular-nums">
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
      </CardContent>
    </Card>
  )
}
