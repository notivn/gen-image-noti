// Admin client of the ChatGPT gateway (chatgpt2api 3.2.2 pool): list / add (OAuth or pasted access token) / renew /
// enable-disable / delete accounts, read the image model catalog, and the "hide image chats" flag
// (image_remove_conversation_after_result). Ported from giapducthang/topskill b958cc7 src/server/chatgpt-gateway-admin.ts
// (framework-free, strings in src/lib/i18n/vi/ai-accounts.ts, fake mode added) and checked against the pristine
// upstream (gateway/chatgpt/upstream):
// - GET  /api/accounts?page=&page_size<=500 -> {items:[account_row], total}   (api/accounts.py, services/account_view.py)
// - GET  /api/accounts/{id} -> {item}
// - POST /api/accounts {tokens, sync_after_import} -> {added, items, removed_ids, errors}
// - DELETE /api/accounts {account_ids} -> {progress_id}; POST /api/accounts/refresh-access-token {account_ids} ->
//   {progress_id}; POST /api/accounts/batch-update {account_ids, status:"正常"|"禁用", operation:"enable"|"disable"} ->
//   {progress_id}; GET /api/accounts/operations/{progress_id} -> {done, error, result}
// - POST /api/accounts/oauth/start {email_hint} -> {session_id, authorize_url, expires_in, redirect_uri_prefix}
// - POST /api/accounts/oauth/finish {session_id, callback} -> {added, items}; POST /api/accounts/sync {account_ids}
// - GET/PATCH /api/settings (PATCH body = revision + the one flag; 409 = stale revision -> retry once)
// - GET /api/model-catalog -> {image_models}
// - errors: {"detail":{"error":"..."}} (api/errors.py), 401 = wrong auth key, 403 = not admin.
// SECURITY: no function returns a token, the callback URL or a full e-mail; every gateway value is coerced to a
// primitive (toAccount) so unknown fields (incl. access_token) never leave this module.
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"

import {
  ADMIN_TIMEOUT_MS,
  chatgptGatewayConfig,
  PROBE_TIMEOUT_MS,
  SLOW_ADMIN_TIMEOUT_MS,
} from "../config"
import { isGatewayError } from "../errors"
import { redactSecrets, translateGatewayMessage } from "../gateway-zh"
import { gatewayFetch, readJson } from "../http"
import { GatewayAdminError } from "./admin-error"
import * as fake from "./fake-admin"
import { isAdminFake } from "./fake-admin"

const a = t.admin

/** Fixed OAuth redirect of the gateway (services/openai_oauth.py platform_oauth_redirect_uri). */
export const CHATGPT_OAUTH_REDIRECT_PREFIX =
  "https://platform.openai.com/auth/callback"
const OAUTH_AUTHORIZE_HOST = "auth.openai.com"
/** management_id: "acct_" + 24 hex (services/account_service.py `_normalize_management_id`). */
const ACCOUNT_ID_RE = /^acct_[0-9a-f]{24}$/
const SESSION_ID_RE = /^[A-Za-z0-9_-]{8,128}$/
const CODE_RE = /^[A-Za-z0-9._~-]{8,2048}$/
const JWT_RE = /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/

export function isChatgptAccountId(id: string): boolean {
  return ACCOUNT_ID_RE.test(id)
}

export type ChatgptGatewayAccountStatus =
  "normal" | "limited" | "abnormal" | "disabled"

/** One pool account, normalized (primitives only, masked e-mail, no token). */
export interface ChatgptGatewayAccount {
  id: string
  emailHint: string
  status: ChatgptGatewayAccountStatus
  reasonCode: string
  statusReason: string | null
  planType: string | null
  hasRefreshToken: boolean
  /** the gateway renews the access token itself (refresh token still valid) */
  autoRenew: boolean
  accessTokenStatus: "valid" | "expiring" | "invalid"
  accessExpiresAt: string | null
  available: boolean
  lastError: string | null
  imageQuota: {
    state: "unlimited" | "unknown" | "exhausted" | "available"
    remaining: number | null
    resetAt: string | null
  }
  successCount: number
  failureCount: number
}

const str = (v: unknown): string =>
  typeof v === "string" ? v : typeof v === "number" ? String(v) : ""
const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null
const secToIso = (v: unknown): string | null => {
  const s = num(v)
  return s !== null && s > 0 ? new Date(s * 1000).toISOString() : null
}

/** "anh.ba@gmail.com" -> "a***@gmail.com"; not an e-mail -> "". */
export function maskEmail(email: string): string {
  const e = email.trim()
  const at = e.indexOf("@")
  if (at < 1 || at === e.length - 1) return ""
  return `${e[0]}***@${e.slice(at + 1)}`
}

/** Gateway message -> Vietnamese (curated sentence; unknown Chinese -> generic; other text redacted). */
function messageVi(raw: string): string {
  return translateGatewayMessage(raw).text
}

/** account_row (services/account_view.py) -> safe, primitives only. null when the id is not a pool id. */
export function toAccount(raw: unknown): ChatgptGatewayAccount | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const id = str(r.id)
  if (!ACCOUNT_ID_RE.test(id)) return null
  const cat = str(r.status_category)
  const status: ChatgptGatewayAccountStatus =
    cat === "limited" || cat === "abnormal" || cat === "disabled"
      ? cat
      : "normal"
  const refresh = str(r.refresh_token_status)
  const access = str(r.access_token_status)
  const quotaState = str(r.quota_state)
  const plan = str(r.plan_label) || str(r.plan)
  const rawError = str(r.status_raw_error) || str(r.last_token_refresh_error)
  const reasonCode = str(r.status_reason_code)
  const reasons = t.chatgptReason as Record<string, string>
  return {
    id,
    emailHint: maskEmail(str(r.email)),
    status,
    reasonCode,
    statusReason: reasons[reasonCode] ?? null,
    planType:
      plan && plan !== "未知" && !/[㐀-鿿]/.test(plan)
        ? plan.slice(0, 40)
        : null,
    hasRefreshToken: refresh === "valid" || refresh === "invalid",
    autoRenew: refresh === "valid",
    accessTokenStatus:
      access === "expiring" || access === "invalid" ? access : "valid",
    accessExpiresAt: secToIso(r.access_token_expires_at),
    available: r.available === true,
    lastError: rawError ? messageVi(rawError) || null : null,
    imageQuota: {
      state:
        quotaState === "unlimited" ||
        quotaState === "unknown" ||
        quotaState === "exhausted"
          ? quotaState
          : "available",
      remaining:
        quotaState === "unlimited" || quotaState === "unknown"
          ? null
          : (num(r.quota_remaining) ?? 0),
      resetAt: secToIso(r.quota_reset_at),
    },
    successCount: Math.max(0, num(r.success_count) ?? 0),
    failureCount: Math.max(0, num(r.failure_count) ?? 0),
  }
}

function firstAccount(items: unknown): ChatgptGatewayAccount | null {
  if (!Array.isArray(items)) return null
  for (const it of items) {
    const acc = toAccount(it)
    if (acc) return acc
  }
  return null
}

/** exp (seconds) of a JWT access token - NOT verified (display only; the gateway uses the token). */
export function decodeJwtExp(token: string): number | null {
  const parts = token.split(".")
  if (parts.length !== 3 || !parts[1]) return null
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8")
    ) as { exp?: unknown }
    const exp = typeof payload.exp === "number" ? payload.exp : Number.NaN
    return Number.isFinite(exp) && exp > 0 ? Math.floor(exp) : null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------------------------------------------
// transport
// ---------------------------------------------------------------------------------------------------------------

async function adminFetch(
  path: string,
  init: { method: string; body?: unknown },
  timeoutMs = ADMIN_TIMEOUT_MS
): Promise<Response> {
  const { url, authKey } = chatgptGatewayConfig()
  if (!authKey)
    throw new GatewayAdminError(a.notConfiguredChatgpt, "unavailable")
  try {
    return await gatewayFetch(
      `${url}${path}`,
      {
        method: init.method,
        headers: {
          Authorization: `Bearer ${authKey}`,
          ...(init.body !== undefined
            ? { "content-type": "application/json" }
            : {}),
        },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      },
      { provider: "chatgpt", timeoutMs }
    )
  } catch (e) {
    if (isGatewayError(e))
      throw new GatewayAdminError(
        a.unreachable("gateway ChatGPT"),
        "unavailable"
      )
    throw e
  }
}

/** Non-2xx admin response -> GatewayAdminError (401/403 = auth key mismatch = configuration problem). */
async function adminError(
  res: Response,
  what: string
): Promise<GatewayAdminError> {
  if (res.status === 401 || res.status === 403)
    return new GatewayAdminError(a.badAuthKey, "unavailable")
  const body = (await readJson(res)) as {
    detail?: unknown
    error?: unknown
  } | null
  const detail = body && typeof body === "object" ? body.detail : undefined
  const raw =
    detail && typeof detail === "object" && !Array.isArray(detail)
      ? str((detail as { error?: unknown }).error)
      : typeof detail === "string"
        ? detail
        : str(body && typeof body === "object" ? body.error : "")
  const notFound =
    res.status === 404 ||
    /account not found|no valid accounts selected/i.test(raw)
  const kind = notFound
    ? "not_found"
    : res.status >= 400 && res.status < 500
      ? "input"
      : "unavailable"
  return new GatewayAdminError(
    messageVi(raw) || a.httpError(what, res.status),
    kind
  )
}

async function jsonObject(
  res: Response
): Promise<Record<string, unknown> | null> {
  const body = await readJson(res)
  return body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : null
}

// ---------------------------------------------------------------------------------------------------------------
// status, settings, models
// ---------------------------------------------------------------------------------------------------------------

export interface ChatgptGatewayStatus {
  configured: boolean
  reachable: boolean
  /** image models of the catalog (GET /api/model-catalog), e.g. ["gpt-image-2"] */
  imageModels: string[]
  error?: string
}

/** Connection test + image models. Never throws. */
export async function getChatgptGatewayStatus(
  timeoutMs = PROBE_TIMEOUT_MS
): Promise<ChatgptGatewayStatus> {
  if (isAdminFake()) return fake.chatgptStatus()
  if (!chatgptGatewayConfig().authKey)
    return {
      configured: false,
      reachable: false,
      imageModels: [],
      error: a.notConfiguredChatgpt,
    }
  try {
    const res = await adminFetch(
      "/api/model-catalog",
      { method: "GET" },
      timeoutMs
    )
    if (!res.ok) throw await adminError(res, a.readSettingsFailed)
    const json = await jsonObject(res)
    const models = Array.isArray(json?.image_models)
      ? json.image_models.map(str).filter((m) => /^[\w.:@/-]{1,80}$/.test(m))
      : []
    return { configured: true, reachable: true, imageModels: models }
  } catch (e) {
    return {
      configured: true,
      reachable: false,
      imageModels: [],
      error:
        e instanceof GatewayAdminError
          ? e.message
          : a.unreachable("gateway ChatGPT"),
    }
  }
}

/** Revision + "hide image chats" flag. Throws GatewayAdminError. */
export async function getChatgptGatewaySettings(): Promise<{
  revision: string
  hideImageChats: boolean
}> {
  if (isAdminFake()) return fake.chatgptSettings()
  const res = await adminFetch("/api/settings", { method: "GET" })
  if (!res.ok) throw await adminError(res, a.readSettingsFailed)
  const json = await jsonObject(res)
  const revision = str(json?.revision)
  if (!revision)
    throw new GatewayAdminError(a.readSettingsFailed, "unavailable")
  const settings =
    json?.settings && typeof json.settings === "object"
      ? (json.settings as Record<string, unknown>)
      : {}
  return {
    revision,
    hideImageChats: settings.image_remove_conversation_after_result === true,
  }
}

/**
 * Turn "hide image chats after the result" on/off. PATCH needs the current `revision` (optimistic lock); the body holds
 * ONLY revision + the flag (exclude_unset: other settings untouched); 409 -> fresh revision, retry once.
 */
export async function setChatgptHideImageChats(
  enabled: boolean
): Promise<void> {
  if (isAdminFake()) return fake.setChatgptHideImageChats(enabled)
  const attempt = async () => {
    const cur = await getChatgptGatewaySettings()
    return adminFetch("/api/settings", {
      method: "PATCH",
      body: {
        revision: cur.revision,
        image_remove_conversation_after_result: enabled,
      },
    })
  }
  let res = await attempt()
  if (res.status === 409) res = await attempt()
  if (!res.ok) throw await adminError(res, a.saveSettingsFailed)
}

// ---------------------------------------------------------------------------------------------------------------
// accounts
// ---------------------------------------------------------------------------------------------------------------

/** Every pool account (pages of 500, cap 2000). Throws GatewayAdminError. */
export async function listChatgptGatewayAccounts(
  timeoutMs = ADMIN_TIMEOUT_MS
): Promise<ChatgptGatewayAccount[]> {
  if (isAdminFake()) return fake.listChatgptAccounts()
  const out: ChatgptGatewayAccount[] = []
  const pageSize = 500
  for (let page = 1; page <= 4; page++) {
    const res = await adminFetch(
      `/api/accounts?page=${page}&page_size=${pageSize}`,
      { method: "GET" },
      timeoutMs
    )
    if (!res.ok) throw await adminError(res, a.readAccountsFailed)
    const json = await jsonObject(res)
    // a 200 without an `items` array is NOT an empty pool: syncing it would delete every ChatGPT row
    if (!Array.isArray(json?.items))
      throw new GatewayAdminError(a.readAccountsFailed, "unavailable")
    const items: unknown[] = json.items
    for (const it of items) {
      const acc = toAccount(it)
      if (acc) out.push(acc)
    }
    const total = num(json?.total) ?? 0
    if (items.length < pageSize || page * pageSize >= total) break
  }
  return out
}

export interface ChatgptOAuthStart {
  sessionId: string
  authorizeUrl: string
  expiresAt: string
}

/** Open an OpenAI login (PKCE) session on the gateway; returns the https://auth.openai.com link for the admin. */
export async function startChatgptOAuth(): Promise<ChatgptOAuthStart> {
  if (isAdminFake()) return fake.startChatgptOAuth()
  const res = await adminFetch("/api/accounts/oauth/start", {
    method: "POST",
    body: { email_hint: "" },
  })
  if (!res.ok) throw await adminError(res, a.oauthStartFailed)
  const json = await jsonObject(res)
  const sessionId = str(json?.session_id)
  const authorizeUrl = str(json?.authorize_url)
  const redirect = str(json?.redirect_uri_prefix)
  if (!SESSION_ID_RE.test(sessionId))
    throw new GatewayAdminError(a.invalidSession, "unavailable")
  let parsed: URL
  try {
    parsed = new URL(authorizeUrl)
  } catch {
    throw new GatewayAdminError(a.invalidAuthorizeUrl, "unavailable")
  }
  // only ever send the admin to the real OpenAI login over https
  if (
    parsed.protocol !== "https:" ||
    parsed.hostname !== OAUTH_AUTHORIZE_HOST ||
    parsed.port !== "" ||
    parsed.username ||
    parsed.password
  )
    throw new GatewayAdminError(a.foreignAuthorizeUrl, "unavailable")
  if (redirect && redirect !== CHATGPT_OAUTH_REDIRECT_PREFIX)
    throw new GatewayAdminError(a.foreignRedirect, "unavailable")
  const ttl = Number.parseInt(str(json?.expires_in), 10)
  const ttlSec = Number.isFinite(ttl) && ttl > 0 ? Math.min(ttl, 3600) : 600
  return {
    sessionId,
    authorizeUrl: parsed.toString(),
    expiresAt: new Date(Date.now() + ttlSec * 1000).toISOString(),
  }
}

/**
 * Normalize what the admin pasted: https://platform.openai.com/auth/callback?code=...&state=... (only code + state are
 * kept) or a bare code. Rejects http, other hosts, javascript:, data:... Throws GatewayAdminError (input).
 */
export function normalizeOAuthCallback(
  callback: string,
  sessionId: string
): string {
  const raw = callback.trim()
  if (!raw) throw new GatewayAdminError(a.callbackEmpty)
  if (raw.length > 4096) throw new GatewayAdminError(a.callbackTooLong)
  if (!raw.includes(":") && !raw.includes("/")) {
    if (!CODE_RE.test(raw)) throw new GatewayAdminError(a.codeInvalid)
    return raw
  }
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new GatewayAdminError(a.callbackInvalid)
  }
  const expected = new URL(CHATGPT_OAUTH_REDIRECT_PREFIX)
  if (url.protocol !== "https:") throw new GatewayAdminError(a.callbackPrefix)
  if (
    url.hostname !== expected.hostname ||
    url.port !== "" ||
    url.username ||
    url.password
  )
    throw new GatewayAdminError(a.callbackHost)
  if (url.pathname.replace(/\/+$/, "") !== expected.pathname)
    throw new GatewayAdminError(a.callbackPrefix)
  const code = url.searchParams.get("code") ?? ""
  const state = url.searchParams.get("state") ?? ""
  if (!code)
    throw new GatewayAdminError(
      url.searchParams.get("error")
        ? a.callbackOpenAiError
        : t.gatewayText.noCode
    )
  if (!CODE_RE.test(code)) throw new GatewayAdminError(a.codeInvalid)
  // state = "<session_id>.<nonce>" (oauth_login_service.py `start`)
  if (state && state.split(".", 1)[0] !== sessionId)
    throw new GatewayAdminError(a.callbackOtherSession)
  const out = new URL(CHATGPT_OAUTH_REDIRECT_PREFIX)
  out.searchParams.set("code", code)
  if (state) out.searchParams.set("state", state)
  return out.toString()
}

/** Ask the gateway to refresh plan + quota of one account (background, best effort). */
async function kickAccountSync(id: string): Promise<void> {
  try {
    await adminFetch("/api/accounts/sync", {
      method: "POST",
      body: { account_ids: [id] },
    })
  } catch {
    /* best effort: the gateway's next sweep does it */
  }
}

/** Finish the OpenAI login: the gateway exchanges the code for access + refresh tokens and stores the account. */
export async function finishChatgptOAuth(
  sessionId: string,
  callback: string
): Promise<{ account: ChatgptGatewayAccount | null }> {
  if (!SESSION_ID_RE.test(sessionId))
    throw new GatewayAdminError(a.sessionInvalid)
  const normalized = normalizeOAuthCallback(callback, sessionId)
  if (isAdminFake()) return fake.finishChatgptOAuth()
  const res = await adminFetch(
    "/api/accounts/oauth/finish",
    { method: "POST", body: { session_id: sessionId, callback: normalized } },
    SLOW_ADMIN_TIMEOUT_MS
  )
  if (!res.ok) throw await adminError(res, a.oauthFinishFailed)
  const account = firstAccount((await jsonObject(res))?.items)
  if (account) await kickAccountSync(account.id)
  return { account }
}

/**
 * Add an account from a pasted access token (chatgpt.com/api/auth/session). No refresh token -> NOT renewed
 * automatically: once `exp` passes the admin must paste a new one.
 */
export async function addChatgptAccountByToken(accessToken: string): Promise<{
  account: ChatgptGatewayAccount
  expiresAt: string | null
}> {
  const token = accessToken.trim()
  if (token.length > 20_000 || !JWT_RE.test(token))
    throw new GatewayAdminError(a.tokenFormat)
  const exp = decodeJwtExp(token)
  if (exp !== null && exp * 1000 <= Date.now())
    throw new GatewayAdminError(a.tokenExpired)
  if (isAdminFake()) return fake.addChatgptAccountByToken(exp)
  const res = await adminFetch(
    "/api/accounts",
    { method: "POST", body: { tokens: [token], sync_after_import: true } },
    SLOW_ADMIN_TIMEOUT_MS
  )
  if (!res.ok) throw await adminError(res, a.addFailed)
  const json = await jsonObject(res)
  const account = firstAccount(json?.items)
  if (!account) {
    const removed = Array.isArray(json?.removed_ids)
      ? json.removed_ids.length
      : 0
    if (removed > 0) throw new GatewayAdminError(a.tokenRemoved)
    const errs = Array.isArray(json?.errors)
      ? (json.errors as Array<Record<string, unknown>>)
      : []
    const first = errs[0] ? str(errs[0].message) || str(errs[0].error) : ""
    throw new GatewayAdminError(first ? messageVi(first) : a.tokenNoAccount)
  }
  return {
    account,
    expiresAt:
      exp !== null
        ? new Date(exp * 1000).toISOString()
        : account.accessExpiresAt,
  }
}

interface GatewayOperation {
  failed: boolean
  result: Record<string, unknown> | null
}

/** Poll GET /api/accounts/operations/{id} until done or the wait ends (null = unknown / still running). */
async function waitOperation(
  progressId: string,
  maxWaitMs: number
): Promise<GatewayOperation | null> {
  const deadline = Date.now() + maxWaitMs
  for (;;) {
    const res = await adminFetch(
      `/api/accounts/operations/${encodeURIComponent(progressId)}`,
      { method: "GET" }
    )
    if (res.ok) {
      const json = await jsonObject(res)
      if (json?.done === true) {
        const result =
          json.result && typeof json.result === "object"
            ? (json.result as Record<string, unknown>)
            : null
        return { failed: !!json.error, result }
      }
    } else if (res.status === 404) {
      return null
    }
    if (Date.now() >= deadline) return null
    await new Promise((r) => setTimeout(r, 400))
  }
}

function operationErrorFor(op: GatewayOperation, id: string): string | null {
  const errs = Array.isArray(op.result?.errors)
    ? (op.result.errors as Array<Record<string, unknown>>)
    : []
  const mine = errs.find((e) => str(e.id) === id) ?? errs[0]
  if (!mine) return null
  return (
    messageVi(str(mine.message) || str(mine.error) || str(mine.code)) ||
    t.gatewayText.operationFailed
  )
}

function assertAccountId(id: string): void {
  if (!ACCOUNT_ID_RE.test(id))
    throw new GatewayAdminError(t.errors.unknownAccount)
}

async function getAccountDetail(id: string): Promise<ChatgptGatewayAccount> {
  const res = await adminFetch(`/api/accounts/${encodeURIComponent(id)}`, {
    method: "GET",
  })
  if (!res.ok) throw await adminError(res, a.readAccountFailed)
  const acc = toAccount((await jsonObject(res))?.item)
  if (!acc) throw new GatewayAdminError(a.badAccountData, "unavailable")
  return acc
}

/** Delete one pool account (background on the gateway; waits ~10 s). pending = accepted, not confirmed yet. */
export async function deleteChatgptAccount(
  id: string
): Promise<{ pending: boolean }> {
  assertAccountId(id)
  if (isAdminFake()) return fake.deleteChatgptAccount(id)
  const res = await adminFetch("/api/accounts", {
    method: "DELETE",
    body: { account_ids: [id] },
  })
  if (res.status === 404) return { pending: false }
  if (!res.ok) throw await adminError(res, a.deleteFailed)
  const progressId = str((await jsonObject(res))?.progress_id)
  if (!progressId) return { pending: true }
  const op = await waitOperation(progressId, 10_000)
  if (!op) return { pending: true }
  const removed = Array.isArray(op.result?.removed_ids)
    ? op.result.removed_ids.map(str)
    : []
  if (op.failed || !removed.includes(id))
    throw new GatewayAdminError(operationErrorFor(op, id) ?? a.deleteNotDone)
  return { pending: false }
}

/**
 * Renew the access token NOW with the refresh token (OAuth accounts only; pasted-token accounts are refused with a
 * clear message). pending = still running on the gateway after ~30 s.
 */
export async function refreshChatgptAccount(
  id: string
): Promise<{ expiresAt: string | null; pending: boolean }> {
  assertAccountId(id)
  if (isAdminFake()) return fake.refreshChatgptAccount(id)
  const before = await getAccountDetail(id)
  if (!before.autoRenew)
    throw new GatewayAdminError(
      before.hasRefreshToken ? a.refreshRevoked : a.refreshManual
    )
  const res = await adminFetch("/api/accounts/refresh-access-token", {
    method: "POST",
    body: { account_ids: [id] },
  })
  if (!res.ok) throw await adminError(res, a.refreshFailed)
  const progressId = str((await jsonObject(res))?.progress_id)
  const op = progressId ? await waitOperation(progressId, 30_000) : null
  if (!op) return { expiresAt: before.accessExpiresAt, pending: true }
  const err = operationErrorFor(op, id)
  if (op.failed || err) throw new GatewayAdminError(err ?? a.refreshNotDone)
  const after = await getAccountDetail(id).catch(() => before)
  return { expiresAt: after.accessExpiresAt, pending: false }
}

/** Enable / disable the account INSIDE the pool (the gateway picks accounts itself, so the app toggle must reach it). */
export async function setChatgptAccountEnabled(
  id: string,
  enabled: boolean
): Promise<{ pending: boolean }> {
  assertAccountId(id)
  if (isAdminFake()) return fake.setChatgptAccountEnabled(id, enabled)
  const res = await adminFetch("/api/accounts/batch-update", {
    method: "POST",
    body: {
      account_ids: [id],
      status: enabled ? "正常" : "禁用",
      operation: enabled ? "enable" : "disable",
    },
  })
  if (!res.ok) throw await adminError(res, a.enableFailed)
  const progressId = str((await jsonObject(res))?.progress_id)
  const op = progressId ? await waitOperation(progressId, 10_000) : null
  if (!op) return { pending: true }
  const err = operationErrorFor(op, id)
  if (op.failed || err) throw new GatewayAdminError(err ?? a.enableFailed)
  return { pending: false }
}

/** Redacted one-line description of an unexpected admin failure (logs only). */
export function adminFailureForLog(e: unknown): string {
  return redactSecrets(
    e instanceof Error ? `${e.name}: ${e.message}` : String(e)
  )
}
