// Admin client of the Gemini gateway (gateway/gemini, from giapducthang/topskill b958cc7 gateway/ + GEN-IMAGE patches):
// one gateway holds MANY Google accounts, each added by pasting its cookies (POST /admin/api/gemini-accounts, see
// .agents/references/gateway-gemini.md). The app keeps only the account id ("gacc_" + 24 hex) as ai_accounts.gateway_ref.
// Ported from topskill src/server/gemini-gateway-admin.ts: silent admin login with GEMINI_GATEWAY_ADMIN_EMAIL/PASSWORD
// (POST /admin/api/login -> {token}, header x-admin-token) and ALWAYS logout in `finally` (sessions live in gateway RAM).
// Every value the gateway returns is coerced to a primitive before leaving this module (topskill: `last_sync` being an
// object once broke the admin page). Pasted cookies are sent once and never returned, logged or stored.
// Framework-free.
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"
import type { GeminiGatewayInstance } from "@/server/env"

import {
  ADMIN_TIMEOUT_MS,
  geminiAdminCreds,
  geminiApiKey,
  geminiGateway,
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

const asText = (v: unknown): string =>
  typeof v === "string"
    ? v
    : typeof v === "number" || typeof v === "boolean"
      ? String(v)
      : ""

const MODEL_RE = /^[\w.:-]{1,60}$/
/** id of an account inside the Gemini gateway (= ai_accounts.gateway_ref) */
export const GEMINI_ACCOUNT_ID_RE = /^gacc_[0-9a-f]{24}$/

export type GeminiAccountState = "ready" | "starting" | "error" | "disabled"

/** One Google account inside the gateway, as the app sees it (no cookie value, only a masked hint). */
export interface GeminiGatewayAccount {
  id: string
  label: string
  enabled: boolean
  ready: boolean
  status: GeminiAccountState
  /** translated + redacted */
  lastError: string | null
  /** "g.a0…xyz1" */
  psidHint: string
  hasPsidts: boolean
  createdAt: string | null
  updatedAt: string | null
}

export interface GeminiGatewayStatus {
  /** GEMINI_GATEWAY_API_KEY set and a gateway address known */
  configured: boolean
  /** GEMINI_GATEWAY_ADMIN_PASSWORD set (accounts can be added / listed) */
  adminConfigured: boolean
  /** /health answered */
  reachable: boolean
  /** base models (gemini-pro, gemini-flash...), session variants "model@name" removed */
  models: string[]
  /** why the gateway could not be read (Vietnamese) */
  error: string | null
}

function gatewayOrThrow(): GeminiGatewayInstance {
  const g = geminiGateway()
  if (!g) throw new GatewayAdminError(a.notConfiguredGemini, "unavailable")
  return g
}

async function call(
  inst: GeminiGatewayInstance,
  path: string,
  init: { method: string; headers?: Record<string, string>; body?: unknown },
  timeoutMs = ADMIN_TIMEOUT_MS
): Promise<Response> {
  try {
    return await gatewayFetch(
      `${inst.url}${path}`,
      {
        method: init.method,
        headers: {
          ...(init.body !== undefined
            ? { "content-type": "application/json" }
            : {}),
          ...(init.headers ?? {}),
        },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      },
      { provider: "gemini", timeoutMs }
    )
  } catch (e) {
    if (isGatewayError(e))
      throw new GatewayAdminError(a.unreachable("Gemini"), "unavailable")
    throw e
  }
}

async function login(
  inst: GeminiGatewayInstance,
  timeoutMs: number
): Promise<string> {
  const creds = geminiAdminCreds()
  if (!creds)
    throw new GatewayAdminError(a.notConfiguredGeminiAdmin, "unavailable")
  const res = await call(
    inst,
    "/admin/api/login",
    { method: "POST", body: { email: creds.email, password: creds.password } },
    timeoutMs
  )
  if (res.status === 401)
    throw new GatewayAdminError(a.badGeminiAdmin, "unavailable")
  if (res.status === 503)
    throw new GatewayAdminError(a.geminiAdminDisabled, "unavailable")
  if (!res.ok)
    throw new GatewayAdminError(a.geminiLoginFailed(res.status), "unavailable")
  const body = (await readJson(res)) as { token?: unknown } | null
  const token = asText(body?.token)
  if (!token) throw new GatewayAdminError(a.geminiNoToken, "unavailable")
  return token
}

/** Best effort, never throws (the gateway expires sessions itself too). */
async function logout(
  inst: GeminiGatewayInstance,
  token: string
): Promise<void> {
  try {
    await call(inst, "/admin/api/logout", {
      method: "POST",
      headers: { "x-admin-token": token },
    })
  } catch {
    /* gateway went away mid-way */
  }
}

type AdminReq = (
  path: string,
  init?: { method?: string; body?: unknown },
  timeoutMs?: number
) => Promise<Record<string, unknown>>

/** Login, run the admin call(s), logout in finally. A non-2xx answer throws GatewayAdminError (status attached). */
async function withAdmin<T>(
  fn: (req: AdminReq) => Promise<T>,
  loginTimeoutMs = ADMIN_TIMEOUT_MS
): Promise<T> {
  const inst = gatewayOrThrow()
  const token = await login(inst, loginTimeoutMs)
  try {
    return await fn(async (path, init = {}, timeoutMs = ADMIN_TIMEOUT_MS) => {
      const res = await call(
        inst,
        path,
        {
          method: init.method ?? "GET",
          headers: { "x-admin-token": token },
          body: init.body,
        },
        timeoutMs
      )
      const body = await readJson(res)
      if (!res.ok) {
        const detail =
          body && typeof body === "object"
            ? asText((body as { detail?: unknown }).detail)
            : ""
        throw new GatewayAdminError(
          translateGatewayMessage(redactSecrets(detail)).text ||
            a.geminiError(res.status),
          res.status === 404
            ? "not_found"
            : res.status >= 500
              ? "unavailable"
              : "input"
        )
      }
      return body && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {}
    })
  } finally {
    await logout(inst, token)
  }
}

function baseModels(raw: unknown): string[] {
  const arr = Array.isArray(raw) ? raw : []
  return arr
    .map(asText)
    .filter((m) => m && !m.includes("@") && MODEL_RE.test(m))
}

const STATES: readonly GeminiAccountState[] = [
  "ready",
  "starting",
  "error",
  "disabled",
]
const ISO_RE = /^\d{4}-\d{2}-\d{2}T/

/** Gateway JSON -> account (null when the id is not a valid account id). Exported for tests. */
export function toGeminiAccount(raw: unknown): GeminiGatewayAccount | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const id = asText(r.id)
  if (!GEMINI_ACCOUNT_ID_RE.test(id)) return null
  const status = asText(r.status) as GeminiAccountState
  const err = asText(r.last_error)
  const date = (v: unknown) => {
    const s = asText(v)
    return ISO_RE.test(s) && !Number.isNaN(Date.parse(s)) ? s : null
  }
  return {
    id,
    label: asText(r.label).trim().slice(0, 80) || `Gemini ${id.slice(-4)}`,
    enabled: r.enabled !== false,
    ready: r.ready === true,
    status: STATES.includes(status) ? status : r.ready ? "ready" : "error",
    lastError: err
      ? translateGatewayMessage(redactSecrets(err)).text.slice(0, 300) || null
      : null,
    psidHint: asText(r.psid_hint).slice(0, 24),
    hasPsidts: r.has_psidts === true,
    createdAt: date(r.created_at),
    updatedAt: date(r.updated_at),
  }
}

function accountOf(body: Record<string, unknown>): GeminiGatewayAccount {
  const acc = toGeminiAccount(body.account)
  if (!acc) throw new GatewayAdminError(a.geminiError(502), "unavailable")
  return acc
}

/** /health of the gateway (no key, no admin login). Never throws. */
export async function getGeminiGatewayStatus(
  timeoutMs = PROBE_TIMEOUT_MS
): Promise<GeminiGatewayStatus> {
  const adminConfigured = !!geminiAdminCreds()
  if (isAdminFake()) return fake.geminiGatewayStatus()
  const g = geminiGateway()
  const status: GeminiGatewayStatus = {
    configured: !!g && !!geminiApiKey(),
    adminConfigured,
    reachable: false,
    models: [],
    error: null,
  }
  if (!g) return status
  try {
    const res = await call(g, "/health", { method: "GET" }, timeoutMs)
    if (!res.ok) {
      status.error = a.geminiError(res.status)
      return status
    }
    const body = (await readJson(res)) as { models?: unknown } | null
    status.reachable = true
    status.models = baseModels(body?.models)
  } catch (e) {
    status.error =
      e instanceof GatewayAdminError ? e.message : a.unreachable("Gemini")
  }
  return status
}

/** Every account of the gateway (oldest first). Throws GatewayAdminError when the list cannot be read. */
export async function listGeminiAccounts(
  timeoutMs = ADMIN_TIMEOUT_MS
): Promise<GeminiGatewayAccount[]> {
  if (isAdminFake()) return fake.listGeminiAccounts()
  const body = await withAdmin(
    (req) => req("/admin/api/gemini-accounts", {}, timeoutMs),
    timeoutMs
  )
  const list = Array.isArray(body.accounts) ? body.accounts : []
  return list.map(toGeminiAccount).filter((x): x is GeminiGatewayAccount => !!x)
}

/**
 * The cookies of one Google account: the whole Cookie line of gemini.google.com (or a JSON export), checked by
 * geminiCookiesSchema. Since about 2026-11-19 Google refuses __Secure-1PSID + __Secure-1PSIDTS alone.
 */
export interface GeminiCookies {
  cookies: string
}

/** Gateway body: the gateway keeps every google.com cookie of the pasted text (app/accounts.py parse_cookies). */
function cookieBody(c: GeminiCookies) {
  return { cookies: c.cookies.trim() }
}

/**
 * Add a Google account from its Cookie line. The gateway connects to Gemini before saving: a refused cookie throws
 * (kind "input") and nothing is kept. The cookies are sent once, never returned or logged.
 */
export async function addGeminiAccount(
  input: { label?: string } & GeminiCookies
): Promise<GeminiGatewayAccount> {
  if (isAdminFake()) return fake.addGeminiAccount(input)
  const r = await withAdmin((req) =>
    req(
      "/admin/api/gemini-accounts",
      {
        method: "POST",
        body: {
          ...(input.label ? { label: input.label } : {}),
          ...cookieBody(input),
        },
      },
      SLOW_ADMIN_TIMEOUT_MS
    )
  )
  return accountOf(r)
}

/** Replace the cookies of an account (validated by the gateway first; the old cookie stays on failure). */
export async function setGeminiAccountCookies(
  id: string,
  cookies: GeminiCookies
): Promise<GeminiGatewayAccount> {
  if (isAdminFake()) return fake.setGeminiAccountCookies(id)
  const r = await withAdmin((req) =>
    req(
      `/admin/api/gemini-accounts/${encodeURIComponent(id)}/cookies`,
      { method: "PUT", body: cookieBody(cookies) },
      SLOW_ADMIN_TIMEOUT_MS
    )
  )
  return accountOf(r)
}

/** Reconnect an account with its stored cookie. */
export async function reconnectGeminiAccount(
  id: string
): Promise<GeminiGatewayAccount> {
  if (isAdminFake()) return fake.reconnectGeminiAccount(id)
  const r = await withAdmin((req) =>
    req(
      `/admin/api/gemini-accounts/${encodeURIComponent(id)}/reconnect`,
      { method: "POST" },
      SLOW_ADMIN_TIMEOUT_MS
    )
  )
  return accountOf(r)
}

/** Remove an account from the gateway (already gone = success). */
export async function deleteGeminiAccount(id: string): Promise<void> {
  if (isAdminFake()) return fake.deleteGeminiAccount(id)
  try {
    await withAdmin((req) =>
      req(`/admin/api/gemini-accounts/${encodeURIComponent(id)}`, {
        method: "DELETE",
      })
    )
  } catch (e) {
    if (e instanceof GatewayAdminError && e.kind === "not_found") return
    throw e
  }
}
