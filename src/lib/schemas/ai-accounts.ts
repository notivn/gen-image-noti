// Zod schemas of /settings/ai-accounts (admin). Safe for client and server. Secrets typed here (access token, OAuth
// callback, Gemini cookies) are validated for shape only and go straight to the gateway: never stored or logged.
import { z } from "zod"

import "./zod-locale"

import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"

import { reauthFieldsSchema } from "./reauth"

const v = t.validation

export const accountIdSchema = z.uuid({ error: v.accountInvalid })

/** The admin read and accepted the risk box (product.md §4.8). */
export const riskAcceptedSchema = z.literal(true, { error: v.riskRequired })

export const accountTargetSchema = z.object({ id: accountIdSchema })

export const LABEL_MAX = 60
export const PRIORITY_MIN = 0
export const PRIORITY_MAX = 999
export const MODEL_RE = /^[\w.:@/-]{1,80}$/

export const updateAccountSchema = z.object({
  id: accountIdSchema,
  label: z
    .string()
    .trim()
    .min(1, v.labelRequired)
    .max(LABEL_MAX, v.labelTooLong(LABEL_MAX)),
  priority: z.coerce
    .number({ error: v.priorityInvalid })
    .int(v.priorityInvalid)
    .min(PRIORITY_MIN, v.priorityInvalid)
    .max(PRIORITY_MAX, v.priorityInvalid),
  /** "" = gateway default */
  defaultModel: z
    .string()
    .trim()
    .max(80)
    .refine((m) => m === "" || MODEL_RE.test(m), v.modelInvalid)
    .transform((m) => (m === "" ? null : m)),
})
export type UpdateAccountInput = z.input<typeof updateAccountSchema>

export const setEnabledSchema = z.object({
  id: accountIdSchema,
  enabled: z.boolean(),
})

export const hideImageChatsSchema = z.object({ enabled: z.boolean() })

export const addChatgptTokenSchema = z.object({
  accessToken: z
    .string()
    .trim()
    .min(1, v.tokenRequired)
    .max(20_000, v.tokenFormat)
    .regex(
      /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/,
      v.tokenFormat
    ),
  riskAccepted: riskAcceptedSchema,
  reauth: reauthFieldsSchema,
})
export type AddChatgptTokenInput = z.input<typeof addChatgptTokenSchema>

export const finishChatgptOAuthSchema = z.object({
  sessionId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{8,128}$/, v.sessionInvalid),
  callback: z
    .string()
    .trim()
    .min(1, v.callbackRequired)
    .max(4096, v.callbackRequired),
  riskAccepted: riskAcceptedSchema,
  reauth: reauthFieldsSchema,
})
export type FinishChatgptOAuthInput = z.input<typeof finishChatgptOAuthSchema>

export const GEMINI_PSID = "__Secure-1PSID"
export const GEMINI_PSIDTS = "__Secure-1PSIDTS"
/** Max length of the pasted Cookie line / cookie export. */
export const GEMINI_COOKIES_MAX = 20_000
/** Max length of one cookie value. */
export const GEMINI_COOKIE_VALUE_MAX = 4096
/** cookie values of Google: base64url-like plus dots ("g.a000...", "sidts-...") */
const COOKIE_VALUE_RE = /^[A-Za-z0-9._-]{20,}$/
/**
 * Cookies a signed-in Google session always carries besides the 2 above. Since about 2026-11-19 Google refuses
 * __Secure-1PSID + __Secure-1PSIDTS alone (HanaokaYuzu/Gemini-API#381): the gateway needs the whole Cookie line.
 */
const SESSION_COOKIES = ["SID", "HSID", "SAPISID", "__Secure-3PSID"]

/**
 * name -> value of every cookie in what was pasted: a Cookie request header (with or without "Cookie:"), a JSON
 * export (array of {name, value} as Cookie-Editor writes it, or an object name -> value). First value wins.
 */
export function parseGeminiCookies(raw: string): Map<string, string> {
  const text = raw.trim().replace(/^cookie:\s*/i, "")
  const found = new Map<string, string>()
  const put = (name: unknown, value: unknown) => {
    if (typeof name !== "string" || typeof value !== "string") return
    const key = name.trim()
    if (key && !found.has(key))
      found.set(key, value.trim().replace(/^"(.*)"$/, "$1"))
  }
  if (text.startsWith("[") || text.startsWith("{")) {
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      return found
    }
    const list = Array.isArray(data)
      ? data
      : data && typeof data === "object" && "cookies" in data
        ? (data as { cookies: unknown }).cookies
        : null
    if (Array.isArray(list)) {
      for (const item of list)
        if (item && typeof item === "object")
          put(
            (item as { name?: unknown }).name,
            (item as { value?: unknown }).value
          )
    } else if (data && typeof data === "object") {
      for (const [name, value] of Object.entries(data)) put(name, value)
    }
    return found
  }
  for (const part of text.split(/[;\r\n]+/)) {
    const eq = part.indexOf("=")
    if (eq > 0) put(part.slice(0, eq), part.slice(eq + 1))
  }
  return found
}

/**
 * The whole Cookie line of gemini.google.com (owner 2026-12-11: Google stopped accepting the 2 cookies alone, so the
 * 2 fields of 0.1.2 became one again). Checked for shape here; the gateway signs in with it before saving.
 */
export const geminiCookiesSchema = z
  .string()
  .max(GEMINI_COOKIES_MAX, v.cookiesTooLong)
  .transform((s) => s.trim().replace(/^cookie:\s*/i, ""))
  .superRefine((text, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message })
    if (!text) return issue(v.cookiesRequired)
    const cookies = parseGeminiCookies(text)
    const psid = cookies.get(GEMINI_PSID)
    const psidts = cookies.get(GEMINI_PSIDTS)
    if (cookies.size === 0) return issue(v.cookiesFormat)
    if (!psid) return issue(v.cookiesNoPsid)
    if (psid.length > GEMINI_COOKIE_VALUE_MAX || !COOKIE_VALUE_RE.test(psid))
      return issue(v.psidFormat)
    if (!psidts) return issue(v.cookiesNoPsidts)
    if (
      psidts.length > GEMINI_COOKIE_VALUE_MAX ||
      !COOKIE_VALUE_RE.test(psidts)
    )
      return issue(v.psidtsFormat)
    if (!SESSION_COOKIES.some((name) => cookies.get(name)))
      return issue(v.cookiesOnlyPair)
  })

export const addGeminiAccountSchema = z.object({
  label: z
    .string()
    .trim()
    .max(LABEL_MAX, v.labelTooLong(LABEL_MAX))
    .optional()
    .default(""),
  cookies: geminiCookiesSchema,
  riskAccepted: riskAcceptedSchema,
  reauth: reauthFieldsSchema,
})
export type AddGeminiAccountInput = z.input<typeof addGeminiAccountSchema>

export const geminiCookieSchema = z.object({
  id: accountIdSchema,
  cookies: geminiCookiesSchema,
  riskAccepted: riskAcceptedSchema,
  reauth: reauthFieldsSchema,
})
export type GeminiCookieInput = z.input<typeof geminiCookieSchema>

export const deleteAccountSchema = accountTargetSchema.extend({
  reauth: reauthFieldsSchema,
})
