"use client"

// Body of /settings/ai-accounts: fake-mode banner, then either one empty state (no connection yet, with the page's
// single brand button "Thêm kết nối") or the failover note + one Panel per provider THAT HAS connections (nothing is
// shown for a provider before the admin adds one): ChatGPT (gateway badge, "ảnh không lưu lịch sử" switch, cards)
// and Gemini (gateway badge, one card per Google account added by cookie). Both panels side by side on xl. Problems
// are said plainly first ("Chưa kết nối được Gemini..."); env / docker details sit in a collapsed "Chi tiết kỹ thuật".
import * as React from "react"
import {
  AiBrain01Icon,
  Alert02Icon,
  ArrowDown01Icon,
  ChatGptIcon,
  GoogleGeminiIcon,
  InformationCircleIcon,
  Wifi01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { EmptyState, Panel, SwitchTile, ToneBadge } from "@/components/app"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"
import { common } from "@/lib/i18n/vi/common"

import { AccountCard } from "./account-card"
import { AddConnectionDialog } from "./add-connection-dialog"
import type { AccountView, AiAccountActions, AiAccountsViewData } from "./types"

// cards inside a provider panel. Two panels side by side (xl): 1 per row, 2 on very wide screens. One panel alone
// (full width): 2 per row from md, 3 from xl, 4 on very wide screens.
const GRID_SPLIT =
  "grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-1 min-[1800px]:grid-cols-2"
const GRID_FULL =
  "grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4"

/** "Kiểm tra kết nối": re-reads both gateways and syncs the account list. */
export function CheckConnectionButton({
  action,
}: {
  action: AiAccountActions["check"]
}) {
  const router = useRouter()
  const [pending, start] = React.useTransition()
  return (
    <Button
      variant="outline"
      className="h-10 md:h-9"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await action().catch(() => null)
          if (!r) toast.error(common.networkError)
          else if (!r.ok) toast.error(r.error)
          else
            toast.success(t.page.checked, {
              description: t.page.checkedSummary(
                r.data.chatgptOk,
                r.data.geminiReady,
                r.data.geminiTotal
              ),
            })
          router.refresh()
        })
      }
    >
      {pending ? (
        <Spinner aria-hidden />
      ) : (
        <HugeiconsIcon
          icon={Wifi01Icon}
          strokeWidth={2}
          data-icon="inline-start"
          aria-hidden
        />
      )}
      {pending ? t.page.checking : t.page.checkConnection}
    </Button>
  )
}

/** Collapsed env / docker details for whoever installed the server (the owner reads the plain sentence above it). */
function TechDetails({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <details
      className={cn(
        "group mt-1 w-full text-left text-[13px] leading-5",
        className
      )}
    >
      <summary className="flex min-h-10 w-fit cursor-pointer list-none items-center gap-1.5 rounded-lg font-medium text-foreground/80 outline-none focus-visible:ring-3 focus-visible:ring-ring/30 [&::-webkit-details-marker]:hidden">
        <HugeiconsIcon
          icon={ArrowDown01Icon}
          strokeWidth={2}
          className="size-4 -rotate-90 transition-transform group-open:rotate-0 motion-reduce:transition-none"
          aria-hidden
        />
        {t.page.techDetails}
      </summary>
      <div className="flex flex-col gap-1.5 pb-1 break-words text-muted-foreground">
        <p className="text-xs">{t.page.techDetailsHint}</p>
        {children}
        <p>{t.page.docsHint}</p>
      </div>
    </details>
  )
}

function RetryButton() {
  const router = useRouter()
  const [pending, start] = React.useTransition()
  return (
    <Button
      variant="outline"
      className="mt-2 h-10 w-fit md:h-9"
      disabled={pending}
      onClick={() => start(() => router.refresh())}
    >
      {pending && <Spinner aria-hidden />}
      {t.page.retry}
    </Button>
  )
}

function HideChatsTile({
  data,
  action,
}: {
  data: AiAccountsViewData
  action: AiAccountActions["setHideImageChats"]
}) {
  const router = useRouter()
  const [checked, setChecked] = React.useOptimistic(data.chatgpt.hideImageChats)
  const [pending, start] = React.useTransition()
  return (
    <SwitchTile
      id="chatgpt-hide-image-chats"
      label={t.chatgpt.hideChats}
      description={
        data.chatgpt.hideImageChatsPending && !pending
          ? `${t.chatgpt.hideChatsHint} ${t.chatgpt.hideChatsPending}`
          : t.chatgpt.hideChatsHint
      }
      checked={checked}
      disabled={pending}
      onCheckedChange={(next) => {
        start(async () => {
          setChecked(next)
          const r = await action({ enabled: next }).catch(() => null)
          if (!r || !r.ok) {
            toast.error(r ? r.error : common.networkError)
            return
          }
          if (r.data.applied)
            toast.success(r.message ?? t.chatgpt.hideChatsSaved(next))
          else toast.warning(t.chatgpt.hideChatsSavedOffline)
          router.refresh()
        })
      }}
    />
  )
}

function AccountGrid({
  label,
  accounts,
  data,
  actions,
  models,
  gatewayUsable,
  className,
}: {
  label: string
  accounts: AccountView[]
  data: AiAccountsViewData
  actions: AiAccountActions
  models: string[]
  gatewayUsable: boolean
  className: string
}) {
  return (
    <ul aria-label={label} className={className}>
      {accounts.map((a) => (
        <AccountCard
          key={a.id}
          account={a}
          models={models}
          actions={actions}
          actorTwoFactor={data.actorTwoFactor}
          gatewayUsable={gatewayUsable}
        />
      ))}
    </ul>
  )
}

function FakeBanner() {
  return (
    <Alert className="rounded-2xl">
      <HugeiconsIcon icon={InformationCircleIcon} strokeWidth={2} aria-hidden />
      <AlertTitle>{t.page.fakeTitle}</AlertTitle>
      <AlertDescription>{t.page.fakeDescription}</AlertDescription>
    </Alert>
  )
}

export function AiAccountsView({
  data,
  actions,
}: {
  data: AiAccountsViewData
  actions: AiAccountActions
}) {
  const chatgpt = data.accounts.filter((a) => a.provider === "chatgpt")
  const gemini = data.accounts.filter((a) => a.provider === "gemini")
  const cg = data.chatgpt
  const gm = data.gemini
  const cgUsable = data.fake || (cg.configured && cg.reachable)
  const gmOff = !gm.configured || !gm.adminConfigured
  const gmUsable = data.fake || (!gmOff && gm.reachable)

  if (chatgpt.length === 0 && gemini.length === 0)
    return (
      <div className="flex flex-col gap-4 lg:gap-5">
        {data.fake && <FakeBanner />}
        <EmptyState
          bordered
          icon={AiBrain01Icon}
          title={t.connect.emptyTitle}
          description={t.connect.emptyDescription}
          action={<AddConnectionDialog data={data} actions={actions} />}
        />
      </div>
    )

  const both = chatgpt.length > 0 && gemini.length > 0
  const grid = both ? GRID_SPLIT : GRID_FULL

  const cgBadge = data.fake ? (
    <ToneBadge tone="info">{t.connection.fake}</ToneBadge>
  ) : !cg.configured ? (
    <ToneBadge tone="neutral">{t.connection.notConfigured}</ToneBadge>
  ) : cg.reachable ? (
    <ToneBadge tone="success">{t.connection.ok}</ToneBadge>
  ) : (
    <ToneBadge tone="danger">{t.connection.down}</ToneBadge>
  )

  const geminiReady = gemini.filter((a) => a.gemini?.ready).length
  const gmBadge = data.fake ? (
    <ToneBadge tone="info">{t.connection.fake}</ToneBadge>
  ) : gmOff ? (
    <ToneBadge tone="neutral">{t.connection.notConfigured}</ToneBadge>
  ) : !gm.reachable ? (
    <ToneBadge tone="danger">{t.connection.down}</ToneBadge>
  ) : geminiReady === gemini.length ? (
    <ToneBadge tone="success">{t.connection.ok}</ToneBadge>
  ) : (
    <ToneBadge tone={geminiReady > 0 ? "warning" : "danger"}>
      {t.gemini.readyCount(geminiReady, gemini.length)}
    </ToneBadge>
  )

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      {data.fake && <FakeBanner />}

      <p className="flex items-start gap-2 text-[13px] leading-5 text-muted-foreground">
        <HugeiconsIcon
          icon={InformationCircleIcon}
          strokeWidth={2}
          className="mt-0.5 size-4 shrink-0"
          aria-hidden
        />
        {t.connect.failoverNote}
      </p>

      <div
        className={cn(
          "flex flex-col gap-4 lg:gap-5",
          both && "xl:grid xl:grid-cols-2 xl:items-start"
        )}
      >
        {chatgpt.length > 0 && (
          <Panel
            id="ai-chatgpt"
            icon={<HugeiconsIcon icon={ChatGptIcon} strokeWidth={2} />}
            title={t.chatgpt.title}
            hint={t.chatgpt.hint}
            aside={
              <>
                <span className="hidden text-[13px] text-muted-foreground tabular-nums sm:inline">
                  {t.page.accountCount(chatgpt.length)}
                </span>
                {cgBadge}
              </>
            }
          >
            {!data.fake && !cg.configured && (
              <Alert>
                <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
                <AlertTitle>{t.chatgpt.notConfiguredTitle}</AlertTitle>
                <AlertDescription>
                  <p>{t.chatgpt.notConfiguredPlain}</p>
                  <TechDetails>
                    <p>{t.chatgpt.notConfiguredHelp}</p>
                  </TechDetails>
                </AlertDescription>
              </Alert>
            )}
            {!data.fake && cg.configured && !cg.reachable && (
              <Alert variant="destructive">
                <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
                <AlertTitle>{t.chatgpt.downTitle}</AlertTitle>
                <AlertDescription>
                  <p>{t.chatgpt.downPlain}</p>
                  <RetryButton />
                  <TechDetails>
                    {cg.error && <p>{cg.error}</p>}
                    <p>{t.chatgpt.downHelp}</p>
                  </TechDetails>
                </AlertDescription>
              </Alert>
            )}
            {(data.fake || cg.configured) && (
              <HideChatsTile data={data} action={actions.setHideImageChats} />
            )}
            <AccountGrid
              label={t.chatgpt.listLabel}
              accounts={chatgpt}
              data={data}
              actions={actions}
              models={cg.imageModels}
              gatewayUsable={cgUsable}
              className={grid}
            />
          </Panel>
        )}

        {gemini.length > 0 && (
          <Panel
            id="ai-gemini"
            icon={<HugeiconsIcon icon={GoogleGeminiIcon} strokeWidth={2} />}
            title={t.gemini.title}
            hint={t.gemini.hint}
            aside={
              <>
                <span className="hidden text-[13px] text-muted-foreground tabular-nums sm:inline">
                  {t.page.accountCount(gemini.length)}
                </span>
                {gmBadge}
              </>
            }
          >
            {!data.fake && gmOff && (
              <Alert>
                <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
                <AlertTitle>{t.gemini.notConfiguredTitle}</AlertTitle>
                <AlertDescription>
                  <p>{t.gemini.notConfiguredPlain}</p>
                  <TechDetails>
                    <p>{t.gemini.notConfiguredHelp}</p>
                  </TechDetails>
                </AlertDescription>
              </Alert>
            )}
            {!data.fake && !gmOff && !gm.reachable && (
              <Alert variant="destructive">
                <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
                <AlertTitle>{t.gemini.downTitle}</AlertTitle>
                <AlertDescription>
                  <p>{t.gemini.downPlain}</p>
                  <RetryButton />
                  <TechDetails>
                    {gm.error && <p>{gm.error}</p>}
                    <p>{t.gemini.downHelp}</p>
                  </TechDetails>
                </AlertDescription>
              </Alert>
            )}
            <AccountGrid
              label={t.gemini.listLabel}
              accounts={gemini}
              data={data}
              actions={actions}
              models={gm.models}
              gatewayUsable={gmUsable}
              className={grid}
            />
          </Panel>
        )}
      </div>
    </div>
  )
}
