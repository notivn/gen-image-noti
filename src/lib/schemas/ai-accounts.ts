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

/** Max length of pasted Gemini cookies (a whole Cookie header or a cookie-editor JSON export of google.com). */
export const GEMINI_COOKIES_MAX = 20_000

/**
 * Pasted cookies of one Google account: whole Cookie header, Cookie-Editor JSON, cookies.txt or the bare
 * __Secure-1PSID value ("g.a000..."). Checked for shape only here; the gateway parses and tests them.
 */
export const geminiCookiesSchema = z
  .string()
  .trim()
  .min(20, v.cookiesRequired)
  .max(GEMINI_COOKIES_MAX, v.cookiesTooLong)
  .refine(
    (s) => s.includes("1PSID") || /^g\.a0[A-Za-z0-9._-]{20,}$/.test(s),
    v.cookiesNoPsid
  )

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
