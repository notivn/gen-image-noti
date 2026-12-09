// Tài khoản AI (/settings/ai-accounts, admin only; product.md §4.8): ChatGPT pool accounts and Gemini gateway
// instances. Every visit syncs the rows with both gateways (short timeout, never fails on a gateway problem), then
// renders the cards. Tokens and cookies never reach this page: only gateway refs, hints and statuses.
import type { Metadata } from "next"
import { PlusSignIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PageHeader } from "@/components/app"
import { AddChatgptDialog } from "@/components/ai-accounts/add-chatgpt-dialog"
import {
  AiAccountsView,
  CheckConnectionButton,
} from "@/components/ai-accounts/ai-accounts-view"
import type { AiAccountActions } from "@/components/ai-accounts/types"
import { Button } from "@/components/ui/button"
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"
import {
  addChatgptTokenAction,
  checkGatewaysAction,
  deleteChatgptAccountAction,
  finishChatgptOAuthAction,
  geminiExtensionAction,
  reconnectGeminiAction,
  refreshChatgptAccountAction,
  setAiAccountEnabledAction,
  setGeminiCookieAction,
  setHideImageChatsAction,
  startChatgptOAuthAction,
  updateAiAccountAction,
} from "@/server/actions/ai-accounts"
import { requireAdmin } from "@/server/auth/session"
import { isGeminiExtensionAvailable } from "@/server/gateways/admin/gemini-admin"
import { PROBE_TIMEOUT_MS } from "@/server/gateways/config"
import { redactSecrets } from "@/server/gateways/gateway-zh"
import {
  listAiAccounts,
  syncAiAccounts,
  type AiGatewaySnapshot,
} from "@/server/services/ai-accounts"
import { getSetting } from "@/server/settings/app-settings"

import { buildAiAccountsViewData, canAddChatgpt } from "./view-data"

export const metadata: Metadata = { title: t.metaTitle }
export const dynamic = "force-dynamic"

const actions: AiAccountActions = {
  check: checkGatewaysAction,
  update: updateAiAccountAction,
  setEnabled: setAiAccountEnabledAction,
  setHideImageChats: setHideImageChatsAction,
  startOAuth: startChatgptOAuthAction,
  finishOAuth: finishChatgptOAuthAction,
  addToken: addChatgptTokenAction,
  refresh: refreshChatgptAccountAction,
  remove: deleteChatgptAccountAction,
  setGeminiCookie: setGeminiCookieAction,
  reconnectGemini: reconnectGeminiAction,
  geminiExtension: geminiExtensionAction,
}

/** Sync with both gateways (never throws: a DB error during sync only leaves the rows as they were). */
async function syncForPage(): Promise<{
  snap: AiGatewaySnapshot | null
  at: Date
}> {
  try {
    return {
      snap: await syncAiAccounts({ timeoutMs: PROBE_TIMEOUT_MS }),
      at: new Date(),
    }
  } catch (e) {
    console.error(
      "[ai-accounts] sync failed:",
      redactSecrets(e instanceof Error ? e.message : String(e))
    )
    return { snap: null, at: new Date() }
  }
}

export default async function AiAccountsPage() {
  const s = await requireAdmin()
  const { snap, at } = await syncForPage()
  const [rows, hideImageChats] = await Promise.all([
    listAiAccounts(),
    getSetting("chatgpt_hide_image_chats"),
  ])

  const data = buildAiAccountsViewData({
    rows,
    snapshot: snap,
    hideImageChats,
    geminiExtension: isGeminiExtensionAvailable(),
    actorTwoFactor: s.user.twoFactorEnabled,
    now: at,
  })
  const canAdd = canAddChatgpt(data)

  const addButton = (
    <Button variant="brand" className="h-10 md:h-9" disabled={!canAdd}>
      <HugeiconsIcon
        icon={PlusSignIcon}
        strokeWidth={2}
        data-icon="inline-start"
        aria-hidden
      />
      {t.chatgpt.add}
    </Button>
  )

  return (
    <div className="flex w-full flex-col">
      <PageHeader
        title={t.title}
        description={t.description}
        actionsExtra={<CheckConnectionButton action={actions.check} />}
        primaryAction={
          canAdd ? (
            <AddChatgptDialog
              actions={actions}
              actorTwoFactor={data.actorTwoFactor}
              fake={data.fake}
              trigger={addButton}
            />
          ) : (
            addButton
          )
        }
      />
      <AiAccountsView data={data} actions={actions} />
    </div>
  )
}
