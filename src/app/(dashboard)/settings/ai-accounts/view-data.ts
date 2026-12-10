// Builds the client view data of /settings/ai-accounts from the stored rows and the gateway snapshot (pure, tested).
// Only hints, refs and statuses are copied: the snapshot carries no token or cookie.
import type {
  AccountView,
  AiAccountsViewData,
} from "@/components/ai-accounts/types"
import type {
  AiAccountCard,
  AiGatewaySnapshot,
} from "@/server/services/ai-accounts"

export function buildAiAccountsViewData(input: {
  rows: AiAccountCard[]
  snapshot: AiGatewaySnapshot | null
  hideImageChats: boolean
  actorTwoFactor: boolean
  now: Date
}): AiAccountsViewData {
  const { rows, snapshot: snap, hideImageChats } = input
  const nowMs = input.now.getTime()
  const accounts: AccountView[] = rows.map((r) => {
    const live =
      r.provider === "chatgpt" ? snap?.chatgpt.live[r.gatewayRef] : undefined
    const gm =
      r.provider === "gemini" ? snap?.gemini.live[r.gatewayRef] : undefined
    return {
      ...r,
      accessExpired:
        !!r.accessExpiresAt && Date.parse(r.accessExpiresAt) < nowMs,
      quota: live?.quota ?? null,
      gemini: gm
        ? {
            ready: gm.ready,
            state: gm.state,
            lastError: gm.lastError,
            hasPsidts: gm.hasPsidts,
          }
        : null,
    }
  })
  const chatgpt = snap?.chatgpt
  const gemini = snap?.gemini
  return {
    fake: snap?.fake ?? false,
    chatgpt: {
      configured: chatgpt?.configured ?? false,
      reachable: chatgpt?.reachable ?? false,
      error: chatgpt?.error ?? null,
      imageModels: chatgpt?.imageModels ?? [],
      hideImageChats,
      hideImageChatsPending:
        !!chatgpt?.configured &&
        chatgpt.gatewayHidesImageChats !== hideImageChats,
    },
    gemini: {
      configured: gemini?.configured ?? false,
      adminConfigured: gemini?.adminConfigured ?? false,
      reachable: gemini?.reachable ?? false,
      error: gemini?.error ?? null,
      models: gemini?.models ?? [],
    },
    accounts,
    actorTwoFactor: input.actorTwoFactor,
  }
}
