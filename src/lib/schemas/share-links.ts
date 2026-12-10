// Zod schemas + pure helpers of the share links of library images (.agents/references/share-links.md). Safe for client
// and server: the dialog validates with the same rules the server actions enforce.
import { z } from "zod"

import "./zod-locale"

import { SHARE_LINK_MODES, type ShareLinkMode } from "@/server/db/enums"
import { shareLinks as t } from "@/lib/i18n/vi/share-links"

import { uuidSchema } from "./library"

export { SHARE_LINK_MODES, type ShareLinkMode }

export const SHARE_PASSWORD_MIN = 8
export const SHARE_PASSWORD_MAX = 128
/** expiry bounds: 5 minutes .. 365 days */
export const SHARE_EXPIRY_MIN_MINUTES = 5
export const SHARE_EXPIRY_MAX_MINUTES = 365 * 24 * 60
/** links of one image that are not revoked (bounds the table and the list in the dialog) */
export const SHARE_LINKS_PER_ITEM_MAX = 20

export const SHARE_EXPIRY_UNITS = ["minutes", "hours", "days"] as const
export type ShareExpiryUnit = (typeof SHARE_EXPIRY_UNITS)[number]

const UNIT_MINUTES: Record<ShareExpiryUnit, number> = {
  minutes: 1,
  hours: 60,
  days: 24 * 60,
}

/** "never" or "in N minutes / hours / days" (from the moment of saving) */
export type ShareExpiry =
  { kind: "never" } | { kind: "in"; amount: number; unit: ShareExpiryUnit }

/** Length of an expiry in minutes (null = never). */
export function expiryMinutes(e: ShareExpiry): number | null {
  return e.kind === "never" ? null : e.amount * UNIT_MINUTES[e.unit]
}

/** Absolute expiry of a link saved at `now` (null = never). */
export function computeShareExpiry(e: ShareExpiry, now: Date): Date | null {
  const m = expiryMinutes(e)
  return m === null ? null : new Date(now.getTime() + m * 60_000)
}

const expiryInSchema = z
  .object({
    kind: z.literal("in"),
    amount: z
      .number({ message: t.errors.amountInvalid })
      .int(t.errors.amountInvalid)
      .positive(t.errors.amountInvalid)
      .max(SHARE_EXPIRY_MAX_MINUTES, t.errors.expiryTooLong),
    unit: z.enum(SHARE_EXPIRY_UNITS),
  })
  .superRefine((v, ctx) => {
    const m = v.amount * UNIT_MINUTES[v.unit]
    if (m < SHARE_EXPIRY_MIN_MINUTES)
      ctx.addIssue({
        code: "custom",
        path: ["amount"],
        message: t.errors.expiryTooShort,
      })
    else if (m > SHARE_EXPIRY_MAX_MINUTES)
      ctx.addIssue({
        code: "custom",
        path: ["amount"],
        message: t.errors.expiryTooLong,
      })
  })

export const shareExpirySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("never") }),
  expiryInSchema,
])

/** Password typed by the owner: NFC-normalised (Vietnamese keyboards compose accents differently), not trimmed. */
const passwordSchema = z
  .string()
  .transform((s) => s.normalize("NFC"))
  .pipe(
    z
      .string()
      .min(SHARE_PASSWORD_MIN, t.errors.passwordTooShort(SHARE_PASSWORD_MIN))
      .max(SHARE_PASSWORD_MAX, t.errors.passwordTooLong(SHARE_PASSWORD_MAX))
  )

const modeSchema = z.enum(SHARE_LINK_MODES)

export const createShareLinkSchema = z
  .object({
    itemId: uuidSchema,
    mode: modeSchema,
    /** only read in mode "password" */
    password: z
      .string()
      .max(SHARE_PASSWORD_MAX * 4)
      .optional(),
    expiry: shareExpirySchema,
    allowDownload: z.boolean().default(true),
  })
  .transform((v, ctx) => {
    if (v.mode !== "password") return { ...v, password: null }
    if (!v.password) {
      ctx.addIssue({
        code: "custom",
        path: ["password"],
        message: t.errors.passwordRequired,
      })
      return z.NEVER
    }
    const p = passwordSchema.safeParse(v.password)
    if (!p.success) {
      ctx.addIssue({
        code: "custom",
        path: ["password"],
        message: p.error.issues[0]?.message ?? t.errors.passwordRequired,
      })
      return z.NEVER
    }
    return { ...v, password: p.data }
  })
export type CreateShareLinkInput = z.input<typeof createShareLinkSchema>

export const updateShareLinkSchema = z
  .object({
    linkId: uuidSchema,
    mode: modeSchema,
    /** mode "password": empty = keep the current password (only when the link already has one) */
    password: z
      .string()
      .max(SHARE_PASSWORD_MAX * 4)
      .optional(),
    expiry: z.union([shareExpirySchema, z.object({ kind: z.literal("keep") })]),
    allowDownload: z.boolean(),
  })
  .transform((v, ctx) => {
    if (v.mode !== "password" || !v.password) return { ...v, password: null }
    const p = passwordSchema.safeParse(v.password)
    if (!p.success) {
      ctx.addIssue({
        code: "custom",
        path: ["password"],
        message: p.error.issues[0]?.message ?? t.errors.passwordRequired,
      })
      return z.NEVER
    }
    return { ...v, password: p.data }
  })
export type UpdateShareLinkInput = z.input<typeof updateShareLinkSchema>

export const shareLinkIdSchema = z.object({ linkId: uuidSchema })
export const shareItemIdSchema = z.object({ itemId: uuidSchema })

/** Public unlock form: shapes only (the token format is checked by the server before any lookup). */
export const unlockShareLinkSchema = z.object({
  token: z.string().max(128),
  password: z.string().max(SHARE_PASSWORD_MAX * 4),
})

/** Filter of /library/shares (?status=) */
export const SHARE_LIST_FILTERS = [
  "all",
  "active",
  "expired",
  "revoked",
] as const
export type ShareListFilter = (typeof SHARE_LIST_FILTERS)[number]

export function parseShareListFilter(raw: unknown): ShareListFilter {
  return typeof raw === "string" &&
    (SHARE_LIST_FILTERS as readonly string[]).includes(raw)
    ? (raw as ShareListFilter)
    : "all"
}

/** Status of a link as shown in the management list (decided by the server, see share/access.ts). */
export const SHARE_LINK_STATUSES = [
  "active",
  "expired",
  "revoked",
  "unavailable",
] as const
export type ShareLinkStatus = (typeof SHARE_LINK_STATUSES)[number]
