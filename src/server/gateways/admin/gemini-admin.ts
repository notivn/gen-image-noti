// Admin client of the Gemini gateway instances (gateway/gemini, from giapducthang/topskill b958cc7 gateway/ + GEN-IMAGE
// patches): status (/health without key + /admin/api/status), cookie update, reconnect, extension token.
// Ported from topskill src/server/gemini-gateway-admin.ts: silent admin login with GEMINI_GATEWAY_ADMIN_EMAIL/PASSWORD
// (POST /admin/api/login -> {token}, header x-admin-token) and ALWAYS logout in `finally` (sessions live in gateway RAM).
// Every value the gateway returns is coerced to a primitive before leaving this module (topskill: `last_sync` being an
// object once broke the admin page). Cookie values are sent once and never returned, logged or stored.
// Framework-free.
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"
import type { GeminiGatewayInstance } from "@/server/env"

import {
  ADMIN_TIMEOUT_MS,
  geminiAdminCreds,
  geminiInstance,
  geminiInstances,
  geminiPublicUrl,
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

export interface GeminiInstanceStatus {
  name: string
  /** /health answered */
  reachable: boolean
  /** Gemini client initialised (cookie accepted) */
  ready: boolean
  /** base models (gemini-pro, gemini-flash...), session variants "model@name" removed */
  models: string[]
  /** null = unknown (admin password not configured or admin call failed) */
  hasCookie: boolean | null
  /** last provider error, translated + redacted */
  lastError: string | null
  defaultModel: string | null
  /** GEMINI_GATEWAY_ADMIN_PASSWORD set (cookie / reconnect / extension possible) */
  adminConfigured: boolean
  /** why the instance could not be read (Vietnamese) */
  error?: string
}

function instanceOrThrow(name: string): GeminiGatewayInstance {
  const inst = geminiInstance(name)
  if (!inst)
    throw new GatewayAdminError(t.errors.unknownInstance(name), "not_found")
  return inst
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
      throw new GatewayAdminError(
        a.unreachable(`Gemini "${inst.name}"`),
        "unavailable"
      )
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

/** Login, run the admin call(s), logout in finally. */
async function withAdmin<T>(
  inst: GeminiGatewayInstance,
  fn: (
    req: (
      path: string,
      init?: { method?: string; body?: unknown },
      timeoutMs?: number
    ) => Promise<Record<string, unknown>>
  ) => Promise<T>,
  loginTimeoutMs = ADMIN_TIMEOUT_MS
): Promise<T> {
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
          translateGatewayMessage(detail).text || a.geminiError(res.status),
          res.status >= 500 ? "unavailable" : "input"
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

/** Read one instance (health + admin status when possible). Never throws. */
export async function probeGeminiInstance(
  inst: GeminiGatewayInstance,
  timeoutMs = PROBE_TIMEOUT_MS
): Promise<GeminiInstanceStatus> {
  if (isAdminFake()) return fake.geminiStatus(inst.name)
  const adminConfigured = !!geminiAdminCreds()
  const status: GeminiInstanceStatus = {
    name: inst.name,
    reachable: false,
    ready: false,
    models: [],
    hasCookie: null,
    lastError: null,
    defaultModel: null,
    adminConfigured,
  }
  try {
    const res = await call(inst, "/health", { method: "GET" }, timeoutMs)
    if (!res.ok) {
      status.error = a.geminiError(res.status)
      return status
    }
    const body = (await readJson(res)) as {
      status?: unknown
      models?: unknown
    } | null
    status.reachable = true
    status.ready = asText(body?.status) === "ok"
    status.models = baseModels(body?.models)
  } catch (e) {
    status.error =
      e instanceof GatewayAdminError
        ? e.message
        : a.unreachable(`Gemini "${inst.name}"`)
    return status
  }
  if (!adminConfigured) return status
  try {
    await withAdmin(
      inst,
      async (req) => {
        const s = await req("/admin/api/status", {}, timeoutMs)
        status.hasCookie = s.has_cookie === true
        const err = asText(s.last_error)
        status.lastError = err
          ? translateGatewayMessage(err).text || null
          : null
        const def = asText(s.default_model)
        status.defaultModel = MODEL_RE.test(def) ? def : null
        if (typeof s.ready === "boolean") status.ready = s.ready
        const models = baseModels(s.models)
        if (models.length) status.models = models
      },
      timeoutMs
    )
  } catch (e) {
    status.error = e instanceof GatewayAdminError ? e.message : undefined
  }
  return status
}

/** Status of every configured instance, in parallel. Never throws. */
export async function probeGeminiInstances(
  timeoutMs = PROBE_TIMEOUT_MS
): Promise<GeminiInstanceStatus[]> {
  return Promise.all(
    geminiInstances().map((i) => probeGeminiInstance(i, timeoutMs))
  )
}

export interface GeminiConnectResult {
  ready: boolean
  models: string[]
  error: string | null
}

function connectResult(body: Record<string, unknown>): GeminiConnectResult {
  const err = asText(body.error)
  return {
    ready: body.ok === true,
    models: baseModels(body.models),
    error: err ? translateGatewayMessage(redactSecrets(err)).text : null,
  }
}

/**
 * Store a new cookie pair on the instance and reconnect (POST /admin/api/cookies). The provider's proxy setting is read
 * first and sent back unchanged (the legacy endpoint overwrites it). Values are trimmed, sent once, never returned.
 */
export async function setGeminiCookies(
  name: string,
  cookies: { psid: string; psidts?: string }
): Promise<GeminiConnectResult> {
  const inst = instanceOrThrow(name)
  if (isAdminFake()) return fake.setGeminiCookies(name)
  const r = await withAdmin(inst, async (req) => {
    const providers = await req("/admin/api/providers")
    const list = Array.isArray(providers.providers) ? providers.providers : []
    const gemini = list.find(
      (p): p is Record<string, unknown> =>
        !!p &&
        typeof p === "object" &&
        (p as { name?: unknown }).name === "gemini"
    )
    const fields =
      gemini?.fields && typeof gemini.fields === "object"
        ? (gemini.fields as Record<string, unknown>)
        : {}
    const proxy = asText(fields.proxy)
    return req(
      "/admin/api/cookies",
      {
        method: "POST",
        body: {
          secure_1psid: cookies.psid.trim(),
          secure_1psidts: (cookies.psidts ?? "").trim(),
          proxy,
        },
      },
      SLOW_ADMIN_TIMEOUT_MS
    )
  })
  const out = connectResult(r)
  if (!out.ready)
    throw new GatewayAdminError(a.geminiCookieRejected(out.error ?? ""))
  return out
}

/** Reconnect the Gemini client of the instance with the stored cookie (POST /admin/api/reconnect). */
export async function reconnectGemini(
  name: string
): Promise<GeminiConnectResult> {
  const inst = instanceOrThrow(name)
  if (isAdminFake()) return fake.reconnectGemini(name)
  const r = await withAdmin(inst, (req) =>
    req("/admin/api/reconnect", { method: "POST" }, SLOW_ADMIN_TIMEOUT_MS)
  )
  const out = connectResult(r)
  if (!out.ready)
    throw new GatewayAdminError(a.geminiReconnectFailed(out.error ?? ""))
  return out
}

export interface GeminiExtensionInfo {
  token: string
  endpoint: string
}

/** Token + endpoint for the "Noti Gemini Sync" extension (shown to the admin on purpose). */
export async function getGeminiExtension(
  name: string
): Promise<GeminiExtensionInfo> {
  const inst = instanceOrThrow(name)
  if (isAdminFake()) return fake.geminiExtension(name)
  const r = await withAdmin(inst, (req) => req("/admin/api/extension"))
  return {
    token: asText(r.token),
    endpoint: extensionEndpoint(asText(r.endpoint)),
  }
}

/** Rotate the extension token (old token stops working). */
export async function rotateGeminiExtension(
  name: string
): Promise<GeminiExtensionInfo> {
  const inst = instanceOrThrow(name)
  if (isAdminFake()) return fake.geminiExtension(name, true)
  const r = await withAdmin(inst, async (req) => {
    const rotated = await req("/admin/api/extension/rotate", { method: "POST" })
    const info = await req("/admin/api/extension")
    return { token: asText(rotated.token), endpoint: asText(info.endpoint) }
  })
  return { token: r.token, endpoint: extensionEndpoint(r.endpoint) }
}

/** Prefer GEMINI_GATEWAY_PUBLIC_URL (what the browser extension can reach) over the gateway's own idea. */
function extensionEndpoint(fromGateway: string): string {
  const pub = geminiPublicUrl()
  return pub ? `${pub.replace(/\/+$/, "")}/api/extension/cookies` : fromGateway
}

/** Extension sync is only offered on a public HTTPS address (open-questions.md #12: paste by hand first). */
export function isGeminiExtensionAvailable(): boolean {
  return /^https:\/\//i.test(geminiPublicUrl() ?? "")
}
