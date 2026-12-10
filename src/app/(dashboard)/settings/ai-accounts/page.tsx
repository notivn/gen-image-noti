// Tài khoản AI (/settings/ai-accounts, admin only; product.md §4.8): connections to ChatGPT (pool accounts of the
// ChatGPT gateway) and Gemini (Google accounts added by cookie to the Gemini gateway). Nothing is listed before the
// admin adds a connection with "Thêm kết nối". Every visit syncs the rows with both gateways (short timeout, never
// fails on a gateway problem), then renders the cards. Tokens and cookies never reach this page: only gateway refs,
// hints and statuses.
import type { Metadata } from "next"

import { PageHeader } from "@/components/app"
import { AddConnectionDialog } from "@/components/ai-accounts/add-connection-dialog"
import {
  AiAccountsView,
  CheckConnectionButton,
} from "@/components/ai-accounts/ai-accounts-view"
import type { AiAccountActions } from "@/components/ai-accounts/types"
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"
import {
  addChatgptTokenAction,
  addGeminiAccountAction,
  checkGatewaysAction,
  deleteChatgptAccountAction,
  deleteGeminiAccountAction,
  finishChatgptOAuthAction,
  reconnectGeminiAction,
  refreshChatgptAccountAction,
  setAiAccountEnabledAction,
  setGeminiCookieAction,
  setHideImageChatsAction,
  startChatgptOAuthAction,
  updateAiAccountAction,
} from "@/server/actions/ai-accounts"
import { requireAdmin } from "@/server/auth/session"
import { PROBE_TIMEOUT_MS } from "@/server/gateways/config"
import { redactSecrets } from "@/server/gateways/gateway-zh"
import {
  listAiAccounts,
  syncAiAccounts,
  type AiGatewaySnapshot,
} from "@/server/services/ai-accounts"
import { getSetting } from "@/server/settings/app-settings"

import { buildAiAccountsViewData } from "./view-data"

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
  addGemini: addGeminiAccountAction,
  setGeminiCookie: setGeminiCookieAction,
  reconnectGemini: reconnectGeminiAction,
  removeGemini: deleteGeminiAccountAction,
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
    actorTwoFactor: s.user.twoFactorEnabled,
    now: at,
  })
  // with no connection yet the brand button sits in the empty state instead (one brand button per page)
  const hasAccounts = data.accounts.length > 0

  return (
    <div className="flex w-full flex-col">
      <PageHeader
        title={t.title}
        description={t.description}
        actionsExtra={<CheckConnectionButton action={actions.check} />}
        primaryAction={
          hasAccounts ? (
            <AddConnectionDialog data={data} actions={actions} />
          ) : undefined
        }
      />
      <AiAccountsView data={data} actions={actions} />
    </div>
  )
}
