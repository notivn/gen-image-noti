"use client"

// Tài khoản -> Phiên đăng nhập: devices signed in to this account. Signing out one device or every other device is
// confirmed first (destructive style); a network failure shows an error toast and keeps the dialog open.
// Tạo ảnh look: a Panel, one slot-style row per device, "Đăng xuất các thiết bị khác" in the footer strip.
import * as React from "react"
import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  ComputerIcon,
  SmartPhone01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { ConfirmDialog, RelativeTime } from "@/components/app"
import { Panel, PanelRow } from "@/components/app/panel"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { ActionResult } from "@/lib/action-result"
import { formatIp } from "@/lib/format-ip"
import { account as tAccount } from "@/lib/i18n/vi/account"
import { common } from "@/lib/i18n/vi/common"

const t = tAccount.sessions

/** Sessions shown before "Hiện thêm" (the current device always comes first). */
const VISIBLE = 5

export interface AccountSession {
  id: string
  device: string
  ip: string | null
  createdAt: string
  lastActiveAt: string
  current: boolean
}

export function SessionsCard({
  sessions,
  revokeOne,
  revokeOthers,
}: {
  sessions: AccountSession[]
  revokeOne: (sessionId: unknown) => Promise<ActionResult>
  revokeOthers: () => Promise<ActionResult>
}) {
  const router = useRouter()
  const [busy, setBusy] = React.useState<string | null>(null)
  const [expanded, setExpanded] = React.useState(false)
  // the session stays set while its confirm dialog animates out (only `confirmOpen` flips)
  const [target, setTarget] = React.useState<AccountSession | null>(null)
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const ordered = React.useMemo(
    () => [...sessions].sort((a, b) => Number(b.current) - Number(a.current)),
    [sessions]
  )
  const others = sessions.filter((s) => !s.current)
  const shown = expanded ? ordered : ordered.slice(0, VISIBLE)
  const hidden = ordered.length - shown.length

  /** false keeps the confirm dialog open (failure or no connection) */
  async function run(
    id: string,
    fn: () => Promise<ActionResult>,
    fallback: string
  ): Promise<boolean> {
    setBusy(id)
    try {
      const res = await fn().catch(() => null)
      if (!res) {
        toast.error(common.networkError)
        return false
      }
      if (!res.ok) {
        toast.error(res.error)
        return false
      }
      toast.success(res.message ?? fallback)
      router.refresh()
      return true
    } finally {
      setBusy(null)
    }
  }

  return (
    <Panel
      title={t.title}
      hint={t.description}
      bodyClassName="gap-3"
      footer={
        others.length > 0 ? (
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] text-muted-foreground">
              {t.othersCount(others.length)}
            </p>
            <ConfirmDialog
              trigger={
                <Button variant="outline" className="h-10">
                  {t.revokeOthers}
                </Button>
              }
              title={t.revokeOthersTitle}
              description={t.revokeOthersDescription}
              confirmLabel={t.revokeOthers}
              destructive
              onConfirm={() =>
                run("others", revokeOthers, t.revokedOthersToast)
              }
            />
          </div>
        ) : (
          <p className="py-1 text-[13px] text-muted-foreground">{t.empty}</p>
        )
      }
    >
      <ul className="flex flex-col gap-2">
        {shown.map((s) => {
          const mobile = /iOS|Android/.test(s.device)
          return (
            <li key={s.id}>
              <PanelRow
                media={
                  <HugeiconsIcon
                    icon={mobile ? SmartPhone01Icon : ComputerIcon}
                    strokeWidth={1.75}
                    aria-hidden
                  />
                }
                title={s.device}
                badges={
                  s.current && (
                    <Badge variant="secondary" className="rounded-full">
                      {t.current}
                    </Badge>
                  )
                }
                meta={
                  <>
                    <span>{formatIp(s.ip) ?? t.unknownIp}</span>
                    <span aria-hidden> · </span>
                    <RelativeTime value={s.lastActiveAt} />
                  </>
                }
                trailing={
                  !s.current && (
                    <Button
                      variant="ghost"
                      className="h-10 px-3"
                      disabled={busy !== null}
                      aria-label={t.revokeLabel(s.device)}
                      onClick={() => {
                        setTarget(s)
                        setConfirmOpen(true)
                      }}
                    >
                      {busy === s.id && <Spinner aria-hidden />}
                      {t.revoke}
                    </Button>
                  )
                }
              />
            </li>
          )
        })}
      </ul>

      {ordered.length > VISIBLE && (
        <Button
          variant="ghost"
          className="h-10 self-center"
          onClick={() => setExpanded((v) => !v)}
        >
          <HugeiconsIcon
            icon={expanded ? ArrowUp01Icon : ArrowDown01Icon}
            strokeWidth={2}
            aria-hidden
          />
          {expanded ? t.showLess : t.showMore(hidden)}
        </Button>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t.revokeOneTitle}
        description={target ? t.revokeOneDescription(target.device) : null}
        confirmLabel={t.revoke}
        destructive
        onConfirm={() =>
          target
            ? run(target.id, () => revokeOne(target.id), t.revokedToast)
            : false
        }
      />
    </Panel>
  )
}
