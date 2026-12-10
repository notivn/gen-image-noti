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
/** Max length of one pasted field (a whole Cookie header pasted by mistake is still read, then cut to the value). */
export const GEMINI_COOKIES_MAX = 20_000
/** Max length of one cookie value. */
export const GEMINI_COOKIE_VALUE_MAX = 4096
/** cookie values of Google: base64url-like plus dots ("g.a000...", "sidts-...") */
const COOKIE_VALUE_RE = /^[A-Za-z0-9._-]{20,}$/

/**
 * The bare value of cookie `name` from what was pasted in its field: the value itself, `name=value;`, a quoted
 * value, or a whole Cookie header (then the value of `name` in it; "" when `name` is absent). Anything else is
 * returned trimmed, for the format check to refuse. "__Secure-1PSID=" never matches "__Secure-1PSIDTS=".
 */
export function extractGeminiCookie(
  raw: string,
  name: typeof GEMINI_PSID | typeof GEMINI_PSIDTS
): string {
  const text = raw.trim().replace(/^cookie:\s*/i, "")
  const m = text.match(new RegExp(`(?:^|[;\\s])${name}=([^;\\s]*)`))
  const value = m ? m[1]! : text.includes("=") ? "" : text
  return value.replace(/^["']+|["';,]+$/g, "").trim()
}

function geminiCookieValue(
  name: typeof GEMINI_PSID | typeof GEMINI_PSIDTS,
  msg: { required: string; format: string }
) {
  return z
    .string()
    .max(GEMINI_COOKIES_MAX, v.cookiesTooLong)
    .transform((s) => extractGeminiCookie(s, name))
    .pipe(
      z
        .string()
        .min(1, msg.required)
        .max(GEMINI_COOKIE_VALUE_MAX, v.cookiesTooLong)
        .regex(COOKIE_VALUE_RE, msg.format)
    )
}

/**
 * The 2 cookies of one Google account, each in its own field (owner 2026-12-10: one free-form field caused errors).
 * Checked for shape only here; the gateway connects to Gemini with them before saving.
 */
export const geminiPsidSchema = geminiCookieValue(GEMINI_PSID, {
  required: v.psidRequired,
  format: v.psidFormat,
}).refine((s) => !s.startsWith("sidts-"), v.psidIsPsidts)
export const geminiPsidtsSchema = geminiCookieValue(GEMINI_PSIDTS, {
  required: v.psidtsRequired,
  format: v.psidtsFormat,
})

export const addGeminiAccountSchema = z.object({
  label: z
    .string()
    .trim()
    .max(LABEL_MAX, v.labelTooLong(LABEL_MAX))
    .optional()
    .default(""),
  psid: geminiPsidSchema,
  psidts: geminiPsidtsSchema,
  riskAccepted: riskAcceptedSchema,
  reauth: reauthFieldsSchema,
})
export type AddGeminiAccountInput = z.input<typeof addGeminiAccountSchema>

export const geminiCookieSchema = z.object({
  id: accountIdSchema,
  psid: geminiPsidSchema,
  psidts: geminiPsidtsSchema,
  riskAccepted: riskAcceptedSchema,
  reauth: reauthFieldsSchema,
})
export type GeminiCookieInput = z.input<typeof geminiCookieSchema>

export const deleteAccountSchema = accountTargetSchema.extend({
  reauth: reauthFieldsSchema,
})
