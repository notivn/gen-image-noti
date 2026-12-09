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
  geminiExtension: boolean
  actorTwoFactor: boolean
  now: Date
}): AiAccountsViewData {
  const { rows, snapshot: snap, hideImageChats } = input
  const probes = new Map((snap?.gemini.instances ?? []).map((p) => [p.name, p]))
  const nowMs = input.now.getTime()
  const accounts: AccountView[] = rows.map((r) => {
    const live =
      r.provider === "chatgpt" ? snap?.chatgpt.live[r.gatewayRef] : undefined
    const probe = r.provider === "gemini" ? probes.get(r.gatewayRef) : undefined
    return {
      ...r,
      accessExpired:
        !!r.accessExpiresAt && Date.parse(r.accessExpiresAt) < nowMs,
      quota: live?.quota ?? null,
      gemini: probe
        ? {
            reachable: probe.reachable,
            ready: probe.ready,
            hasCookie: probe.hasCookie,
            models: probe.models,
            lastError: probe.lastError,
            adminConfigured: probe.adminConfigured,
            error: probe.error ?? null,
          }
        : null,
    }
  })
  const chatgpt = snap?.chatgpt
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
    geminiConfigured: snap?.gemini.configured ?? false,
    geminiExtension: input.geminiExtension,
    accounts,
    actorTwoFactor: input.actorTwoFactor,
  }
}

/** The page can add ChatGPT accounts (fake mode or a reachable configured gateway). */
export function canAddChatgpt(data: AiAccountsViewData): boolean {
  return data.fake || (data.chatgpt.configured && data.chatgpt.reachable)
}
