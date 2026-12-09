"use client"

// Body of /settings/ai-accounts: fake-mode banner, ChatGPT section (gateway connection, "ảnh không lưu lịch sử"
// switch, account cards) and Gemini section (one card per configured instance). The page header (with the single
// brand button "Thêm tài khoản ChatGPT") is rendered by the server page. Problems are said plainly first ("Chưa bật
// Gemini. Nhờ người cài đặt bật giúp bạn."); env / docker details sit in a collapsed "Chi tiết kỹ thuật".
import * as React from "react"
import {
  AiBrain01Icon,
  Alert02Icon,
  ArrowDown01Icon,
  InformationCircleIcon,
  PlusSignIcon,
  ServerStack01Icon,
  Wifi01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { EmptyState, SwitchTile, ToneBadge } from "@/components/app"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"
import { common } from "@/lib/i18n/vi/common"

import { AccountCard } from "./account-card"
import { AddChatgptDialog } from "./add-chatgpt-dialog"
import type { AccountView, AiAccountActions, AiAccountsViewData } from "./types"

const GRID = "grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3"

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

function SectionHeader({
  id,
  title,
  description,
  badge,
}: {
  id: string
  title: string
  description: string
  badge: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={id} className="text-lg leading-7 font-semibold">
          {title}
        </h2>
        {badge}
      </div>
      <p className="text-sm text-pretty text-muted-foreground">{description}</p>
    </div>
  )
}

/** Collapsed env / docker details for whoever installed the server (the owner reads the plain sentence above it). */
function TechDetails({ children }: { children: React.ReactNode }) {
  return (
    <details className="group mt-1 w-full text-left text-[13px] leading-5">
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
  modelsOf,
  gatewayUsable,
}: {
  label: string
  accounts: AccountView[]
  data: AiAccountsViewData
  actions: AiAccountActions
  modelsOf: (a: AccountView) => string[]
  gatewayUsable: (a: AccountView) => boolean
}) {
  return (
    <ul aria-label={label} className={GRID}>
      {accounts.map((a) => (
        <AccountCard
          key={a.id}
          account={a}
          models={modelsOf(a)}
          actions={actions}
          actorTwoFactor={data.actorTwoFactor}
          extensionAvailable={data.geminiExtension}
          gatewayUsable={gatewayUsable(a)}
        />
      ))}
    </ul>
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
  const cgUsable = data.fake || (cg.configured && cg.reachable)

  const cgBadge = data.fake ? (
    <ToneBadge tone="info">{t.connection.fake}</ToneBadge>
  ) : !cg.configured ? (
    <ToneBadge tone="neutral">{t.connection.notConfigured}</ToneBadge>
  ) : cg.reachable ? (
    <ToneBadge tone="success">{t.connection.ok}</ToneBadge>
  ) : (
    <ToneBadge tone="danger">{t.connection.down}</ToneBadge>
  )

  const geminiLive = gemini.filter((a) => a.gemini)
  const geminiReady = geminiLive.filter((a) => a.gemini?.ready).length
  const gmBadge = data.fake ? (
    <ToneBadge tone="info">{t.connection.fake}</ToneBadge>
  ) : !data.geminiConfigured ? (
    <ToneBadge tone="neutral">{t.connection.notConfigured}</ToneBadge>
  ) : geminiLive.length > 0 && geminiReady === geminiLive.length ? (
    <ToneBadge tone="success">{t.connection.ok}</ToneBadge>
  ) : (
    <ToneBadge tone={geminiReady > 0 ? "warning" : "danger"}>
      {t.gemini.readyCount(geminiReady, geminiLive.length)}
    </ToneBadge>
  )

  return (
    <div className="flex flex-col gap-8">
      {data.fake && (
        <Alert>
          <HugeiconsIcon
            icon={InformationCircleIcon}
            strokeWidth={2}
            aria-hidden
          />
          <AlertTitle>{t.page.fakeTitle}</AlertTitle>
          <AlertDescription>{t.page.fakeDescription}</AlertDescription>
        </Alert>
      )}

      <section aria-labelledby="ai-chatgpt" className="flex flex-col gap-4">
        <SectionHeader
          id="ai-chatgpt"
          title={t.chatgpt.title}
          description={t.chatgpt.description}
          badge={cgBadge}
        />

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

        {chatgpt.length > 0 ? (
          <AccountGrid
            label={t.chatgpt.listLabel}
            accounts={chatgpt}
            data={data}
            actions={actions}
            modelsOf={() => cg.imageModels}
            gatewayUsable={() => cgUsable}
          />
        ) : (
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon={AiBrain01Icon}
              title={t.chatgpt.emptyTitle}
              description={
                cgUsable ? t.chatgpt.emptyDescription : t.add.gatewayDown
              }
              action={
                cgUsable ? (
                  <AddChatgptDialog
                    actions={actions}
                    actorTwoFactor={data.actorTwoFactor}
                    fake={data.fake}
                    trigger={
                      <Button variant="outline" className="h-10 md:h-9">
                        <HugeiconsIcon
                          icon={PlusSignIcon}
                          strokeWidth={2}
                          data-icon="inline-start"
                          aria-hidden
                        />
                        {t.chatgpt.add}
                      </Button>
                    }
                  />
                ) : (
                  <RetryButton />
                )
              }
            />
          </div>
        )}
      </section>

      <section aria-labelledby="ai-gemini" className="flex flex-col gap-4">
        <SectionHeader
          id="ai-gemini"
          title={t.gemini.title}
          description={t.gemini.description}
          badge={gmBadge}
        />
        {!data.fake && !data.geminiConfigured && gemini.length > 0 && (
          <Alert>
            <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
            <AlertTitle>{t.gemini.notConfiguredTitle}</AlertTitle>
            <AlertDescription>
              <p>{t.gemini.emptyPlain}</p>
              <TechDetails>
                <p>{t.gemini.notConfiguredHelp}</p>
              </TechDetails>
            </AlertDescription>
          </Alert>
        )}
        {!data.fake &&
          geminiLive.length > 0 &&
          geminiLive.every((a) => !a.gemini?.reachable) && (
            <Alert variant="destructive">
              <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
              <AlertTitle>{t.gemini.downTitle}</AlertTitle>
              <AlertDescription>
                <p>{t.gemini.downPlain}</p>
                <RetryButton />
                <TechDetails>
                  <p>{t.gemini.downHelp}</p>
                </TechDetails>
              </AlertDescription>
            </Alert>
          )}
        {gemini.length > 0 ? (
          <AccountGrid
            label={t.gemini.listLabel}
            accounts={gemini}
            data={data}
            actions={actions}
            modelsOf={(a) => a.gemini?.models ?? []}
            gatewayUsable={(a) => data.fake || !!a.gemini?.reachable}
          />
        ) : null}
        {gemini.length > 0 ? (
          <TechDetails>
            <p>{t.gemini.addHelp}</p>
          </TechDetails>
        ) : (
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon={ServerStack01Icon}
              title={t.gemini.emptyTitle}
              description={t.gemini.emptyPlain}
              action={
                <div className="flex flex-col items-center gap-1">
                  <RetryButton />
                  <TechDetails>
                    <p>{t.gemini.emptyDescription}</p>
                  </TechDetails>
                </div>
              }
            />
          </div>
        )}
      </section>
    </div>
  )
}
