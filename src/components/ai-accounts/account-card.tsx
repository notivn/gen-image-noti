"use client"

// One AI account (a ChatGPT pool account or a Gemini gateway instance): status, limits, renewal / connection, today's
// image count, model and priority; enable switch; Gemini quick actions (paste cookie, reconnect); "more" menu with edit,
// renew (ChatGPT, auto-renew accounts), extension (Gemini, public HTTPS only) and delete (ChatGPT, password + TOTP
// re-auth like adding an account).
import * as React from "react"
import {
  ChatGptIcon,
  CookieIcon,
  Delete02Icon,
  GoogleGeminiIcon,
  MoreHorizontalIcon,
  PencilEdit02Icon,
  RefreshIcon,
  Key01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { ReauthDialog, StatusBadge, ToneBadge } from "@/components/app"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import {
  aiAccounts as t,
  formatVnDate,
  formatVnShort,
} from "@/lib/i18n/vi/ai-accounts"
import { common } from "@/lib/i18n/vi/common"

import { EditAccountDialog } from "./edit-account-dialog"
import { GeminiCookieDialog } from "./gemini-cookie-dialog"
import { GeminiExtensionDialog } from "./gemini-extension-dialog"
import type { AccountView, AiAccountActions } from "./types"

type Dialog = "edit" | "cookie" | "extension" | "delete" | null

export function AccountCard({
  account,
  models,
  actions,
  actorTwoFactor,
  extensionAvailable,
  gatewayUsable,
}: {
  account: AccountView
  models: string[]
  actions: AiAccountActions
  actorTwoFactor: boolean
  /** Gemini extension endpoint is public HTTPS */
  extensionAvailable: boolean
  /** false when the provider's gateway is down: gateway-side actions are disabled */
  gatewayUsable: boolean
}) {
  const router = useRouter()
  const [dialog, setDialog] = React.useState<Dialog>(null)
  // optimistic while the toggle runs; falls back to the saved value when the transition ends (failure included)
  const [enabled, setEnabled] = React.useOptimistic(account.enabled)
  const [busy, startBusy] = React.useTransition()
  const [busyWhat, setBusyWhat] = React.useState<
    "toggle" | "renew" | "reconnect" | null
  >(null)

  const isChatgpt = account.provider === "chatgpt"
  const gemini = account.gemini
  const adminOk = isChatgpt || !!gemini?.adminConfigured
  const canGateway = gatewayUsable && adminOk

  function run(
    what: "toggle" | "renew" | "reconnect",
    call: () => Promise<{
      ok: boolean
      message?: string
      error?: string
    } | null>,
    before?: () => void
  ) {
    setBusyWhat(what)
    startBusy(async () => {
      before?.()
      const r = await call().catch(() => null)
      setBusyWhat(null)
      if (!r) toast.error(common.networkError)
      else if (!r.ok) toast.error(r.error)
      else if (r.message) toast.success(r.message)
      router.refresh()
    })
  }

  function toggle(next: boolean) {
    run(
      "toggle",
      () => actions.setEnabled({ id: account.id, enabled: next }),
      () => setEnabled(next)
    )
  }

  const meta: React.ReactNode[] = []
  if (isChatgpt) {
    const q = account.quota
    if (account.status === "usage_limited" && account.limitedUntil)
      meta.push(t.card.limitedUntil(formatVnShort(account.limitedUntil)))
    else if (q) {
      if (q.state === "unlimited") meta.push(t.chatgpt.quotaUnlimited)
      else if (q.state === "available" && q.remaining != null)
        meta.push(t.chatgpt.quotaLeft(q.remaining))
      else if (q.state === "exhausted")
        meta.push(
          q.resetAt
            ? t.chatgpt.quotaResetAt(formatVnShort(q.resetAt))
            : t.chatgpt.quotaExhausted
        )
      else meta.push(t.chatgpt.quotaUnknown)
    }
    if (account.autoRenew) {
      const exp = account.accessExpiresAt
      meta.push(
        exp
          ? `${t.chatgpt.autoRenew} · ${t.chatgpt.expiresAt(formatVnDate(exp))}`
          : t.chatgpt.autoRenew
      )
    } else if (account.accessExpired) meta.push(t.chatgpt.expired)
    else
      meta.push(
        account.accessExpiresAt
          ? `${t.chatgpt.noAutoRenew} · ${t.chatgpt.expiresAt(formatVnDate(account.accessExpiresAt))}`
          : t.chatgpt.noAutoRenew
      )
  } else if (gemini) {
    meta.push(
      !gemini.reachable
        ? t.gemini.unreachable
        : gemini.ready
          ? t.gemini.connected
          : t.gemini.notReady
    )
    if (gemini.hasCookie != null)
      meta.push(gemini.hasCookie ? t.gemini.hasCookie : t.gemini.noCookie)
    if (account.status === "usage_limited" && account.limitedUntil)
      meta.push(t.card.limitedUntil(formatVnShort(account.limitedUntil)))
  }
  meta.push(t.card.imagesToday(account.imagesToday))
  meta.push(
    account.defaultModel
      ? t.card.model(account.defaultModel)
      : t.card.modelDefault
  )
  meta.push(t.card.priority(account.priority))

  const errorText =
    account.lastError ??
    (gemini && !gemini.ready ? (gemini.lastError ?? gemini.error) : null)
  const subtitle = [
    account.emailHint !== account.label ? account.emailHint : null,
    account.planHint,
  ]
    .filter(Boolean)
    .join(" · ")
  const switchId = `acc-enabled-${account.id}`

  return (
    <li className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 text-card-foreground shadow-xs">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
          <HugeiconsIcon
            icon={isChatgpt ? ChatGptIcon : GoogleGeminiIcon}
            strokeWidth={2}
            aria-hidden
          />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium" title={account.label}>
            {account.label}
          </p>
          {subtitle && (
            <p className="truncate text-sm text-muted-foreground">{subtitle}</p>
          )}
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {!enabled ? (
              <ToneBadge tone="neutral">{t.card.disabled}</ToneBadge>
            ) : gemini && !gemini.reachable ? (
              <ToneBadge tone="danger">{t.gemini.unreachable}</ToneBadge>
            ) : (
              <StatusBadge kind="aiAccount" status={account.status} />
            )}
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-10 shrink-0"
              aria-label={t.card.actions}
            >
              <HugeiconsIcon
                icon={MoreHorizontalIcon}
                strokeWidth={2}
                aria-hidden
              />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto min-w-52">
            <DropdownMenuItem onSelect={() => setDialog("edit")}>
              <HugeiconsIcon
                icon={PencilEdit02Icon}
                strokeWidth={2}
                aria-hidden
              />
              {t.card.edit}
            </DropdownMenuItem>
            {isChatgpt && account.autoRenew && (
              <DropdownMenuItem
                disabled={!canGateway || busy}
                onSelect={() =>
                  run("renew", () => actions.refresh({ id: account.id }))
                }
              >
                <HugeiconsIcon icon={RefreshIcon} strokeWidth={2} aria-hidden />
                {t.chatgpt.renew}
              </DropdownMenuItem>
            )}
            {!isChatgpt && extensionAvailable && (
              <DropdownMenuItem
                disabled={!canGateway}
                onSelect={() => setDialog("extension")}
              >
                <HugeiconsIcon icon={Key01Icon} strokeWidth={2} aria-hidden />
                {t.gemini.extension}
              </DropdownMenuItem>
            )}
            {isChatgpt && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  disabled={!canGateway}
                  onSelect={() => setDialog("delete")}
                >
                  <HugeiconsIcon
                    icon={Delete02Icon}
                    strokeWidth={2}
                    aria-hidden
                  />
                  {t.card.delete}
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
        {meta.map((m, i) => (
          <li key={i} className="min-w-0 break-words">
            {m}
          </li>
        ))}
        {account.lastCheckedAt && (
          <li className="text-xs">
            {t.card.checkedAt(formatVnShort(account.lastCheckedAt))}
          </li>
        )}
      </ul>

      {!isChatgpt && gemini && !gemini.adminConfigured && (
        <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning-strong">
          {t.gemini.adminMissing}
        </p>
      )}

      {errorText && enabled && account.status !== "active" && (
        <div className="rounded-lg bg-destructive/10 px-3 py-2 text-sm">
          <p className="font-medium text-destructive-strong">
            {t.card.lastError}
          </p>
          <p className="break-words text-foreground/80">{errorText}</p>
        </div>
      )}

      <div className="mt-auto flex flex-col gap-3 border-t pt-3">
        <label
          htmlFor={switchId}
          className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-sm"
        >
          <span>{t.card.enabled}</span>
          <span className="flex items-center gap-2">
            {busyWhat === "toggle" && <Spinner aria-hidden />}
            <Switch
              id={switchId}
              checked={enabled}
              onCheckedChange={toggle}
              disabled={busy || (isChatgpt && !gatewayUsable)}
            />
          </span>
        </label>
        {!isChatgpt && (
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              className="h-10"
              disabled={!canGateway}
              onClick={() => setDialog("cookie")}
            >
              <HugeiconsIcon
                icon={CookieIcon}
                strokeWidth={2}
                data-icon="inline-start"
                aria-hidden
              />
              {t.gemini.pasteCookie}
            </Button>
            <Button
              variant="outline"
              className="h-10"
              disabled={!canGateway || busy}
              onClick={() =>
                run("reconnect", () =>
                  actions.reconnectGemini({ id: account.id })
                )
              }
            >
              {busyWhat === "reconnect" ? (
                <Spinner aria-hidden />
              ) : (
                <HugeiconsIcon
                  icon={RefreshIcon}
                  strokeWidth={2}
                  data-icon="inline-start"
                  aria-hidden
                />
              )}
              {busyWhat === "reconnect"
                ? t.gemini.reconnecting
                : t.gemini.reconnect}
            </Button>
          </div>
        )}
        {isChatgpt && busyWhat === "renew" && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner aria-hidden />
            {t.chatgpt.renewing}
          </p>
        )}
      </div>

      <EditAccountDialog
        account={account}
        models={models}
        open={dialog === "edit"}
        onOpenChange={(o) => setDialog(o ? "edit" : null)}
        action={actions.update}
      />
      {!isChatgpt && (
        <GeminiCookieDialog
          account={account}
          open={dialog === "cookie"}
          onOpenChange={(o) => setDialog(o ? "cookie" : null)}
          action={actions.setGeminiCookie}
          actorTwoFactor={actorTwoFactor}
        />
      )}
      {!isChatgpt && extensionAvailable && (
        <GeminiExtensionDialog
          account={account}
          open={dialog === "extension"}
          onOpenChange={(o) => setDialog(o ? "extension" : null)}
          action={actions.geminiExtension}
          actorTwoFactor={actorTwoFactor}
        />
      )}
      {isChatgpt && (
        <ReauthDialog
          open={dialog === "delete"}
          onOpenChange={(o) => setDialog(o ? "delete" : null)}
          twoFactorEnabled={actorTwoFactor}
          idPrefix={`delete-reauth-${account.id}`}
          texts={{
            title: t.chatgpt.deleteTitle,
            description: t.chatgpt.deleteDescription(account.label),
            submit: t.card.delete,
          }}
          destructive
          onSubmit={(reauth) => actions.remove({ id: account.id, reauth })}
          onSuccess={(_, message) => {
            toast.success(message ?? t.chatgpt.deleted)
            router.refresh()
          }}
        />
      )}
    </li>
  )
}
