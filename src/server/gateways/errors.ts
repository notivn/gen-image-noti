// Gateway error model: one code set for both providers (architecture.md §5 "Lỗi"), retry hints for the worker and a
// Vietnamese message that is safe to show (no token / cookie / key, no Han characters). Maps HTTP status + body of
// chatgpt2api 3.2.2 (`{"error":{"message","type","code"}}` on /v1, `{"detail":{"error":...}}` elsewhere; codes from
// services/image_failure.py) and of the Gemini gateway (`{"detail": "..."}`, to_http_error + GEN-IMAGE PATCH 5: 422 = no
// image). Framework-free (worker-safe).
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"
import type { AiProvider } from "@/server/db/enums"

import { redactSecrets, translateGatewayMessage } from "./gateway-zh"

export const GATEWAY_ERROR_CODES = [
  "auth_failed",
  "usage_limit",
  "no_image",
  "content_policy",
  "timeout",
  "busy",
  "bad_request",
  "internal",
  "GATEWAY_UNAVAILABLE",
] as const
export type GatewayErrorCode = (typeof GATEWAY_ERROR_CODES)[number]

/**
 * `retryable` = the same job may succeed when run again (possibly on another account / later):
 * timeout, busy, internal, usage_limit (another account or after limitedUntil). Not retryable: the request itself is
 * refused (no_image, content_policy, bad_request), the account is broken (auth_failed: mark it, pick another) or the
 * gateway is misconfigured / down (GATEWAY_UNAVAILABLE: tell the admin, do not hammer it).
 */
export const RETRYABLE: Record<GatewayErrorCode, boolean> = {
  auth_failed: false,
  usage_limit: true,
  no_image: false,
  content_policy: false,
  timeout: true,
  busy: true,
  bad_request: false,
  internal: true,
  GATEWAY_UNAVAILABLE: false,
}

/** Codes that say something about the ACCOUNT (the worker should mark it via markAccountStatus). */
export const ACCOUNT_ERROR_STATUS: Partial<
  Record<GatewayErrorCode, "usage_limited" | "auth_failed">
> = {
  usage_limit: "usage_limited",
  auth_failed: "auth_failed",
}

export function isGatewayErrorCode(v: unknown): v is GatewayErrorCode {
  return (
    typeof v === "string" &&
    (GATEWAY_ERROR_CODES as readonly string[]).includes(v)
  )
}

/** Default Vietnamese message of a code. */
export function defaultUserMessage(
  code: GatewayErrorCode,
  provider?: AiProvider
): string {
  if (code === "auth_failed") return t.errors.auth_failed[provider ?? "chatgpt"]
  return t.errors[code]
}

export interface GatewayErrorInit {
  code: GatewayErrorCode
  provider?: AiProvider
  /** HTTP status returned by the gateway (none for network errors) */
  status?: number
  retryAfterSec?: number
  /** Vietnamese message; default = message of the code */
  userMessage?: string
  /** redacted technical detail for logs (never shown raw to staff) */
  detail?: string
  /** machine code of the gateway body (chatgpt2api `error.code`, lower case), when it sent one */
  upstreamCode?: string
  retryable?: boolean
  cause?: unknown
}

/** A failed gateway call. `message` (logs) and `userMessage` (UI) never contain secrets. */
export class GatewayError extends Error {
  readonly code: GatewayErrorCode
  readonly retryable: boolean
  readonly retryAfterSec?: number
  readonly userMessage: string
  readonly provider?: AiProvider
  readonly status?: number
  readonly detail?: string
  readonly upstreamCode?: string

  constructor(init: GatewayErrorInit) {
    const detail = init.detail ? redactSecrets(init.detail) : undefined
    super(
      `gateway ${init.provider ?? "?"} ${init.code}${init.status ? ` HTTP ${init.status}` : ""}${detail ? `: ${detail}` : ""}`,
      init.cause !== undefined ? { cause: init.cause } : undefined
    )
    this.name = "GatewayError"
    this.code = init.code
    this.retryable = init.retryable ?? RETRYABLE[init.code]
    this.retryAfterSec = init.retryAfterSec
    this.userMessage =
      init.userMessage ?? defaultUserMessage(init.code, init.provider)
    this.provider = init.provider
    this.status = init.status
    this.detail = detail
    if (init.upstreamCode) this.upstreamCode = init.upstreamCode
  }
}

const POOL_EMPTY_RE = /没有可用|无可用账号|账号池为空|no available account/i

/**
 * ChatGPT gateway refused because NO pool account can take the request right now (chatgpt2api
 * `no_available_account`, or its message): the whole provider is out, not just one account.
 */
export function isChatgptPoolExhausted(e: {
  code: string
  upstreamCode?: string
  detail?: string
}): boolean {
  return (
    e.code === "usage_limit" &&
    (e.upstreamCode === "no_available_account" ||
      POOL_EMPTY_RE.test(e.detail ?? ""))
  )
}

export function isGatewayError(e: unknown): e is GatewayError {
  return e instanceof GatewayError
}

// ---------------------------------------------------------------------------------------------------------------
// Response body -> {message, code}
// ---------------------------------------------------------------------------------------------------------------

export interface ParsedErrorBody {
  /** human message (any language) */
  message: string
  /** machine code of chatgpt2api (`error.code`), lower case */
  code: string
}

function str(v: unknown): string {
  return typeof v === "string" ? v : typeof v === "number" ? String(v) : ""
}

/**
 * Extract message + code from the body shapes the two gateways use:
 * `{"error":{"message","code"}}`, `{"detail":{"error":"..."}}`, `{"detail":"..."}`, `{"detail":[{msg}]}`, `{"error":"..."}`.
 */
export function parseErrorBody(body: unknown): ParsedErrorBody {
  if (typeof body === "string") return { message: body, code: "" }
  if (!body || typeof body !== "object") return { message: "", code: "" }
  const b = body as Record<string, unknown>
  const err = b.error
  if (err && typeof err === "object" && !Array.isArray(err)) {
    const e = err as Record<string, unknown>
    return {
      message: str(e.message) || str(e.error),
      code: str(e.code).toLowerCase(),
    }
  }
  if (typeof err === "string") return { message: err, code: "" }
  const detail = b.detail
  if (typeof detail === "string") return { message: detail, code: "" }
  if (Array.isArray(detail)) {
    const first = detail.find(
      (d): d is Record<string, unknown> => !!d && typeof d === "object"
    )
    return { message: first ? str(first.msg) : "", code: "" }
  }
  if (detail && typeof detail === "object") {
    const d = detail as Record<string, unknown>
    if (d.error && typeof d.error === "object")
      return parseErrorBody({ error: d.error })
    return { message: str(d.error) || str(d.message), code: str(d.code) }
  }
  return { message: str(b.message), code: str(b.code).toLowerCase() }
}

/** chatgpt2api image failure codes (services/image_failure.py FAILURE_POLICIES + aliases) -> app code. */
const CHATGPT_CODE_MAP: Record<string, GatewayErrorCode> = {
  invalid_api_key: "GATEWAY_UNAVAILABLE",
  permission_denied: "GATEWAY_UNAVAILABLE",
  auth_invalid: "auth_failed",
  invalid_access_token: "auth_failed",
  token_invalid: "auth_failed",
  token_invalidated: "auth_failed",
  token_revoked: "auth_failed",
  image_quota_exhausted: "usage_limit",
  quota_exhausted: "usage_limit",
  insufficient_quota: "usage_limit",
  upstream_rate_limited: "usage_limit",
  rate_limit_exceeded: "usage_limit",
  file_upload_throttled: "usage_limit",
  no_available_account: "usage_limit",
  content_policy_violation: "content_policy",
  moderation_blocked: "content_policy",
  safety_blocked: "content_policy",
  upstream_text_reply: "no_image",
  no_image_generated: "no_image",
  invalid_image_input: "bad_request",
  unsupported_model: "bad_request",
  unsupported_image_model: "bad_request",
  image_poll_timeout: "timeout",
  image_stream_timeout: "timeout",
  upstream_connection_timeout: "timeout",
  connection_timeout: "timeout",
  upstream_timeout: "timeout",
  conversation_not_ready: "busy",
  upstream_unavailable: "busy",
  upstream_connection_failed: "busy",
  connection_failed: "busy",
  task_interrupted: "busy",
  image_tool_error: "internal",
  image_stream_interrupted: "internal",
  upstream_error: "internal",
  internal_error: "internal",
  image_download_failed: "internal",
}

function byStatus(
  provider: AiProvider,
  status: number,
  message: string
): GatewayErrorCode {
  if (status === 401) {
    // Gemini: "Invalid API key" = wrong app key; any other 401 = cookie problem
    return /invalid api key/i.test(message)
      ? "GATEWAY_UNAVAILABLE"
      : provider === "gemini"
        ? "auth_failed"
        : "GATEWAY_UNAVAILABLE"
  }
  // Gemini: the account of X-Gemini-Account was removed from the gateway = this account is unusable (pick another)
  if (
    status === 404 &&
    provider === "gemini" &&
    /tài khoản gemini/i.test(message)
  )
    return "auth_failed"
  if (status === 403 || status === 404 || status === 405)
    return "GATEWAY_UNAVAILABLE"
  if (status === 408 || status === 504) return "timeout"
  if (status === 409) return "busy"
  if (status === 413) return "bad_request"
  if (status === 422) return provider === "gemini" ? "no_image" : "bad_request"
  if (status === 429) return "usage_limit"
  if (status === 503) return "busy"
  if (status >= 400 && status < 500) return "bad_request"
  return "internal"
}

/** `Retry-After` header (seconds or HTTP date) -> seconds, capped at 1 day. */
export function parseRetryAfter(
  value: string | null | undefined
): number | undefined {
  if (!value) return undefined
  const s = value.trim()
  if (/^\d+$/.test(s)) return Math.min(Number(s), 86_400)
  const at = Date.parse(s)
  if (Number.isNaN(at)) return undefined
  const sec = Math.ceil((at - Date.now()) / 1000)
  return sec > 0 ? Math.min(sec, 86_400) : undefined
}

/**
 * HTTP error of a generation call -> GatewayError. Order: chatgpt2api machine code, then known message patterns (they
 * refine an ambiguous status, e.g. 400 "sensitive word" = content_policy, Gemini 429 "session busy" = busy), then status.
 */
export function gatewayErrorFromHttp(
  provider: AiProvider,
  status: number,
  body: unknown,
  retryAfterHeader?: string | null
): GatewayError {
  const parsed = parseErrorBody(body)
  const translated = translateGatewayMessage(parsed.message)
  let code: GatewayErrorCode
  if (provider === "chatgpt" && parsed.code && CHATGPT_CODE_MAP[parsed.code]) {
    code = CHATGPT_CODE_MAP[parsed.code]!
  } else if (translated.code) {
    code = translated.code
    // a message hint never upgrades a wrong-app-key 401 into an account problem
    if (status === 401 && /invalid api key/i.test(parsed.message))
      code = "GATEWAY_UNAVAILABLE"
  } else {
    code = byStatus(provider, status, parsed.message)
  }
  // a gateway refusing our key is a configuration problem, never "the user's session ended"
  if (status === 403) code = "GATEWAY_UNAVAILABLE"

  // Curated sentence for content refusals (says WHY); otherwise the message of the code.
  const userMessage =
    translated.matched && (code === "content_policy" || code === "bad_request")
      ? translated.text
      : undefined
  return new GatewayError({
    code,
    provider,
    status,
    userMessage,
    detail: parsed.message || parsed.code || undefined,
    ...(parsed.code ? { upstreamCode: parsed.code } : {}),
    retryAfterSec: parseRetryAfter(retryAfterHeader),
  })
}

/** Network failure (connection refused, DNS, reset) or our own timeout. */
export function gatewayErrorFromNetwork(
  provider: AiProvider,
  cause: unknown,
  timedOut: boolean
): GatewayError {
  if (timedOut)
    return new GatewayError({
      code: "timeout",
      provider,
      cause,
      detail: "request timed out",
    })
  const c = cause as { cause?: { code?: unknown }; code?: unknown } | null
  const sysCode = str(c?.cause?.code ?? c?.code)
  return new GatewayError({
    code: "GATEWAY_UNAVAILABLE",
    provider,
    cause,
    detail:
      sysCode || (cause instanceof Error ? cause.message : "network error"),
  })
}
