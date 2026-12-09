// Zod schemas of the Thư viện feature (list filters, item/batch actions, logo versions). Safe for client and server.
import { z } from "zod"

import "./zod-locale"

import { BATCH_COUNT_MAX, GENERATION_MODES } from "@/server/db/enums"
import { logoPlacementSchema } from "@/lib/logo-grid"

export const uuidSchema = z
  .string()
  .trim()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    "Mã không hợp lệ"
  )
  .transform((s) => s.toLowerCase())

/** Status groups shown in the filter (one chip may cover several batch statuses). */
export const LIBRARY_STATUS_FILTERS = [
  "all",
  "running",
  "done",
  "error",
  "cancelled",
] as const
export type LibraryStatusFilter = (typeof LIBRARY_STATUS_FILTERS)[number]

export const LIBRARY_MODE_FILTERS = ["all", ...GENERATION_MODES] as const
export type LibraryModeFilter = (typeof LIBRARY_MODE_FILTERS)[number]

export const LIBRARY_SCOPES = ["mine", "all"] as const
export type LibraryScope = (typeof LIBRARY_SCOPES)[number]

export const LIBRARY_PAGE_SIZE = 24

/** errorCode the worker writes while an item waits for a free AI account (neutral state, not a failure). */
export const WAITING_ACCOUNT_CODE = "waiting_account"

/**
 * Failure codes where running the same request again cannot help: the AI refused the content or produced no image
 * for this prompt / photo. The UI offers "Sửa mô tả và tạo lại" (Studio pre-filled) instead of a plain retry.
 */
export const EDIT_TO_RETRY_CODES: ReadonlySet<string> = new Set([
  "content_policy",
  "no_image",
  "bad_request",
])

/** Does a failed item need a changed prompt / photo rather than a retry? */
export function needsEditToRetry(code: string | null | undefined): boolean {
  return !!code && EDIT_TO_RETRY_CODES.has(code)
}

/** Filters of /library (also the URL search params). Invalid values fall back to the defaults. */
export const libraryFiltersSchema = z.object({
  mode: z.enum(LIBRARY_MODE_FILTERS).catch("all"),
  status: z.enum(LIBRARY_STATUS_FILTERS).catch("all"),
  /** undefined = the default for the viewer (admins: all, staff: mine) */
  scope: z.enum(LIBRARY_SCOPES).optional().catch(undefined),
  q: z
    .string()
    .trim()
    .max(100)
    .optional()
    .catch(undefined)
    .transform((s) => (s ? s : undefined)),
})
export type LibraryFilters = z.infer<typeof libraryFiltersSchema>

/** Parse Next.js searchParams (string | string[] | undefined values). */
export function parseLibraryFilters(
  params: Record<string, string | string[] | undefined>
): LibraryFilters {
  const one = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v
  return libraryFiltersSchema.parse({
    mode: one(params.mode),
    status: one(params.status),
    scope: one(params.scope),
    q: one(params.q),
  })
}

/** URL query of a filter set (defaults omitted). */
export function libraryFiltersQuery(f: Partial<LibraryFilters>): string {
  const p = new URLSearchParams()
  if (f.mode && f.mode !== "all") p.set("mode", f.mode)
  if (f.status && f.status !== "all") p.set("status", f.status)
  if (f.scope) p.set("scope", f.scope)
  if (f.q) p.set("q", f.q)
  const s = p.toString()
  return s ? `?${s}` : ""
}

export const loadMoreSchema = z.object({
  filters: libraryFiltersSchema,
  cursor: z.string().min(1).max(200),
})

export const batchIdSchema = z.object({ batchId: uuidSchema })

export const itemIdsSchema = z.object({
  itemIds: z
    .array(uuidSchema)
    .min(1)
    .max(BATCH_COUNT_MAX * 5),
})

/** Apply a logo preset to items; admins may override cell / opacity for this render only. */
export const applyLogoSchema = z.object({
  itemIds: z.array(uuidSchema).min(1).max(BATCH_COUNT_MAX),
  presetId: uuidSchema,
  override: logoPlacementSchema
    .pick({ row: true, col: true, opacity: true })
    .optional(),
})
export type ApplyLogoInput = z.infer<typeof applyLogoSchema>

/** Switch the displayed version of an item: an output_versions id, or "plain" for the original. */
export const selectVersionSchema = z.object({
  itemId: uuidSchema,
  version: z.union([z.literal("plain"), uuidSchema]),
})

/** `items` query of GET /api/batches/[id]/download: comma separated item ids (empty = every finished image). */
export function parseItemIdsParam(raw: string | null): string[] | null {
  if (!raw) return []
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
  if (parts.length > BATCH_COUNT_MAX) return null
  const out: string[] = []
  for (const p of parts) {
    const r = uuidSchema.safeParse(p)
    if (!r.success) return null
    if (!out.includes(r.data)) out.push(r.data)
  }
  return out
}
