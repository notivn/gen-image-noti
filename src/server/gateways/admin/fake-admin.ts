// GATEWAY_FAKE=1 for the ADMIN side: an in-memory ChatGPT pool (one demo account at start) and Gemini instances that
// are "connected", so /settings/ai-accounts, the sync into ai_accounts and the e2e tests work without gateways or real
// accounts. State lives on globalThis (survives dev hot reload; reset per process). Never touches the network.
// Framework-free.
import { isGatewayFake } from "@/server/env"

import type { ChatgptGatewayAccount } from "./chatgpt-accounts"
import type {
  GeminiConnectResult,
  GeminiExtensionInfo,
  GeminiInstanceStatus,
} from "./gemini-admin"

export function isAdminFake(): boolean {
  return isGatewayFake()
}

interface FakeState {
  accounts: ChatgptGatewayAccount[]
  hideImageChats: boolean
  revision: number
  seq: number
  extensionToken: Record<string, string>
}

const KEY = Symbol.for("gen-image.fake-gateway-admin")

function hex24(n: number): string {
  return n.toString(16).padStart(24, "0")
}

function demoAccount(
  n: number,
  autoRenew: boolean,
  expiresAt: string | null
): ChatgptGatewayAccount {
  return {
    id: `acct_${hex24(n)}`,
    emailHint: `d***@example.com`,
    status: "normal",
    reasonCode: "",
    statusReason: null,
    planType: "Plus",
    hasRefreshToken: autoRenew,
    autoRenew,
    accessTokenStatus: "valid",
    accessExpiresAt: expiresAt,
    available: true,
    lastError: null,
    imageQuota: { state: "available", remaining: 40, resetAt: null },
    successCount: 0,
    failureCount: 0,
  }
}

function state(): FakeState {
  const g = globalThis as unknown as Record<symbol, FakeState | undefined>
  let s = g[KEY]
  if (!s) {
    s = {
      accounts: [
        demoAccount(
          1,
          true,
          new Date(Date.now() + 9 * 86_400_000).toISOString()
        ),
      ],
      hideImageChats: false,
      revision: 1,
      seq: 1,
      extensionToken: {},
    }
    g[KEY] = s
  }
  return s
}

/** Test helper: forget the fake pool. */
export function resetFakeAdminForTests(): void {
  const g = globalThis as unknown as Record<symbol, FakeState | undefined>
  g[KEY] = undefined
}

// ---- ChatGPT ----

export function chatgptStatus() {
  return {
    configured: true,
    reachable: true,
    imageModels: ["gpt-image-2", "gpt-image-1"],
  }
}

export function chatgptSettings() {
  const s = state()
  return { revision: String(s.revision), hideImageChats: s.hideImageChats }
}

export function setChatgptHideImageChats(enabled: boolean): void {
  const s = state()
  s.hideImageChats = enabled
  s.revision++
}

export function listChatgptAccounts(): ChatgptGatewayAccount[] {
  return state().accounts.map((acc) => ({
    ...acc,
    imageQuota: { ...acc.imageQuota },
  }))
}

export function startChatgptOAuth() {
  const id = `fake${Date.now().toString(36)}`
  return {
    sessionId: id,
    authorizeUrl: `https://auth.openai.com/oauth/authorize?fake=1&state=${id}.x`,
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
  }
}

export function finishChatgptOAuth(): { account: ChatgptGatewayAccount } {
  const s = state()
  const acc = demoAccount(
    ++s.seq,
    true,
    new Date(Date.now() + 9 * 86_400_000).toISOString()
  )
  s.accounts.push(acc)
  return { account: acc }
}

export function addChatgptAccountByToken(exp: number | null) {
  const s = state()
  const expiresAt = exp ? new Date(exp * 1000).toISOString() : null
  const acc = demoAccount(++s.seq, false, expiresAt)
  s.accounts.push(acc)
  return { account: acc, expiresAt }
}

export function deleteChatgptAccount(id: string) {
  const s = state()
  s.accounts = s.accounts.filter((x) => x.id !== id)
  return { pending: false }
}

export function refreshChatgptAccount(id: string) {
  const acc = state().accounts.find((x) => x.id === id)
  const expiresAt = new Date(Date.now() + 9 * 86_400_000).toISOString()
  if (acc) acc.accessExpiresAt = expiresAt
  return { expiresAt, pending: false }
}

export function setChatgptAccountEnabled(id: string, enabled: boolean) {
  const acc = state().accounts.find((x) => x.id === id)
  if (acc) acc.status = enabled ? "normal" : "disabled"
  return { pending: false }
}

// ---- Gemini ----

export function geminiStatus(name: string): GeminiInstanceStatus {
  return {
    name,
    reachable: true,
    ready: true,
    models: ["gemini-flash", "gemini-pro", "gemini-flash-lite"],
    hasCookie: true,
    lastError: null,
    defaultModel: "gemini-flash",
    adminConfigured: true,
  }
}

export function setGeminiCookies(_name: string): GeminiConnectResult {
  return { ready: true, models: ["gemini-flash", "gemini-pro"], error: null }
}

export function reconnectGemini(_name: string): GeminiConnectResult {
  return { ready: true, models: ["gemini-flash", "gemini-pro"], error: null }
}

export function geminiExtension(
  name: string,
  rotate = false
): GeminiExtensionInfo {
  const s = state()
  if (rotate || !s.extensionToken[name])
    s.extensionToken[name] = `fake-ext-${name}-${Date.now().toString(36)}`
  return {
    token: s.extensionToken[name]!,
    endpoint: "https://gemini.example.invalid/api/extension/cookies",
  }
}
