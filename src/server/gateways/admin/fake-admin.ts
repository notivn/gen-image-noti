// GATEWAY_FAKE=1 for the ADMIN side: an in-memory ChatGPT pool (one demo account at start) and an in-memory list of
// Gemini cookie accounts (empty at start), so /settings/ai-accounts, the sync into ai_accounts and the e2e tests work without gateways or real
// accounts. State lives on globalThis (survives dev hot reload; reset per process). Never touches the network.
// Framework-free.
import { isGatewayFake } from "@/server/env"

import type { ChatgptGatewayAccount } from "./chatgpt-accounts"
import { GatewayAdminError } from "./admin-error"
import type { GeminiGatewayAccount, GeminiGatewayStatus } from "./gemini-admin"

export function isAdminFake(): boolean {
  return isGatewayFake()
}

interface FakeState {
  accounts: ChatgptGatewayAccount[]
  hideImageChats: boolean
  revision: number
  seq: number
}

const KEY = Symbol.for("gen-image.fake-gateway-admin")
const GEMINI_KEY = Symbol.for("gen-image.fake-gemini-accounts")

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

// ---- Gemini (one gateway, many cookie accounts) ----

/** Fake cookie accounts: one demo account at start (like the ChatGPT pool), the admin adds more from the page. */
function geminiState(): GeminiGatewayAccount[] {
  const g = globalThis as unknown as Record<symbol, GeminiGatewayAccount[]>
  return (g[GEMINI_KEY] ??= [demoGemini()])
}

function demoGemini(): GeminiGatewayAccount {
  const at = new Date().toISOString()
  return {
    id: `gacc_${hex24(0xa000)}`,
    label: "Gemini demo",
    enabled: true,
    ready: true,
    status: "ready",
    lastError: null,
    psidHint: "g.a0…demo",
    hasPsidts: true,
    createdAt: at,
    updatedAt: at,
  }
}

export function geminiGatewayStatus(): GeminiGatewayStatus {
  return {
    configured: true,
    adminConfigured: true,
    reachable: true,
    models: ["gemini-flash", "gemini-pro", "gemini-flash-lite"],
    error: null,
  }
}

export function listGeminiAccounts(): GeminiGatewayAccount[] {
  return geminiState().map((a) => ({ ...a }))
}

/** __Secure-1PSID starting with "g.a0badcookie" = the cookie is refused (tests of the error path). */
export function addGeminiAccount(input: {
  label?: string
  cookies: string
}): GeminiGatewayAccount {
  if (input.cookies.includes("__Secure-1PSID=g.a0badcookie"))
    throw new GatewayAdminError(
      "Google không nhận phiên đăng nhập này (cookie thiếu hoặc đã hết hạn). Mở gemini.google.com đang đăng nhập, chép lại CẢ DÒNG Cookie rồi dán lại.",
      "input"
    )
  const list = geminiState()
  const s = state()
  s.seq += 1
  const now = new Date().toISOString()
  const acc: GeminiGatewayAccount = {
    id: `gacc_${hex24(0xa000 + s.seq)}`,
    label: input.label?.trim() || `Gemini ${list.length + 1}`,
    enabled: true,
    ready: true,
    status: "ready",
    lastError: null,
    psidHint: "g.a0…fake",
    hasPsidts: true,
    createdAt: now,
    updatedAt: now,
  }
  list.push(acc)
  return { ...acc }
}

function findGemini(id: string): GeminiGatewayAccount {
  const acc = geminiState().find((a) => a.id === id)
  if (!acc)
    throw new GatewayAdminError(
      `Không có tài khoản Gemini '${id}'.`,
      "not_found"
    )
  return acc
}

export function setGeminiAccountCookies(id: string): GeminiGatewayAccount {
  const acc = findGemini(id)
  Object.assign(acc, {
    ready: true,
    status: "ready",
    lastError: null,
    updatedAt: new Date().toISOString(),
  })
  return { ...acc }
}

export function reconnectGeminiAccount(id: string): GeminiGatewayAccount {
  return setGeminiAccountCookies(id)
}

export function deleteGeminiAccount(id: string): void {
  const list = geminiState()
  const i = list.findIndex((a) => a.id === id)
  if (i >= 0) list.splice(i, 1)
}
