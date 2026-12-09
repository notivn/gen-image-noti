// Client-side shapes of /settings/ai-accounts (built by the page from src/server/services/ai-accounts.ts; no secrets)
// and the server actions passed down as props (client components never import src/server).
import type { ActionResult } from "@/lib/action-result"

export type Provider = "chatgpt" | "gemini"
export type AccountStatus =
  "active" | "usage_limited" | "auth_failed" | "blocked" | "disabled"

export interface QuotaView {
  state: "unlimited" | "unknown" | "exhausted" | "available"
  remaining: number | null
  resetAt: string | null
}

export interface AccountView {
  id: string
  provider: Provider
  label: string
  gatewayRef: string
  emailHint: string | null
  planHint: string | null
  status: AccountStatus
  limitedUntil: string | null
  enabled: boolean
  priority: number
  defaultModel: string | null
  autoRenew: boolean
  accessExpiresAt: string | null
  /** access token already expired (computed on the server at render time) */
  accessExpired: boolean
  imagesToday: number
  lastCheckedAt: string | null
  lastError: string | null
  /** ChatGPT: live pool data (null when the gateway was not read) */
  quota: QuotaView | null
  /** Gemini: live instance data (null when not configured any more) */
  gemini: GeminiInstanceView | null
}

export interface GeminiInstanceView {
  reachable: boolean
  ready: boolean
  hasCookie: boolean | null
  models: string[]
  lastError: string | null
  adminConfigured: boolean
  error: string | null
}

export interface ChatgptGatewayView {
  configured: boolean
  reachable: boolean
  error: string | null
  imageModels: string[]
  hideImageChats: boolean
  /** gateway flag differs from the app setting / unknown */
  hideImageChatsPending: boolean
}

export interface AiAccountsViewData {
  fake: boolean
  chatgpt: ChatgptGatewayView
  geminiConfigured: boolean
  geminiExtension: boolean
  accounts: AccountView[]
  actorTwoFactor: boolean
}

export interface OAuthStartView {
  sessionId: string
  authorizeUrl: string
  expiresAt: string
}

export interface ExtensionView {
  token: string
  endpoint: string
}

export interface AiAccountActions {
  check: () => Promise<
    ActionResult<{
      chatgptOk: boolean
      geminiReady: number
      geminiTotal: number
    }>
  >
  update: (input: unknown) => Promise<ActionResult>
  setEnabled: (input: unknown) => Promise<ActionResult>
  setHideImageChats: (
    input: unknown
  ) => Promise<ActionResult<{ applied: boolean }>>
  startOAuth: () => Promise<ActionResult<OAuthStartView>>
  finishOAuth: (
    input: unknown
  ) => Promise<ActionResult<{ accountId: string | null }>>
  addToken: (
    input: unknown
  ) => Promise<ActionResult<{ expiresAt: string | null }>>
  refresh: (
    input: unknown
  ) => Promise<ActionResult<{ expiresAt: string | null; pending: boolean }>>
  remove: (input: unknown) => Promise<ActionResult>
  setGeminiCookie: (input: unknown) => Promise<ActionResult>
  reconnectGemini: (input: unknown) => Promise<ActionResult>
  geminiExtension: (input: unknown) => Promise<ActionResult<ExtensionView>>
}
