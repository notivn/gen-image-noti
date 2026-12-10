// Zod schemas of the Thư viện feature (list filters, item/batch actions, logo versions, batch name / folder / tags).
// Safe for client and server.
import { z } from "zod"

import "./zod-locale"

import { BATCH_COUNT_MAX, GENERATION_MODES } from "@/server/db/enums"
import { library as t } from "@/lib/i18n/vi/library"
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

/** "Lưới / Danh sách" of /library (?view=list) */
export const LIBRARY_VIEWS = ["grid", "list"] as const
export type LibraryView = (typeof LIBRARY_VIEWS)[number]

/** folder filter value of the batches without a folder ("Chưa phân loại") */
export const UNFILED_FOLDER = "none"

export const BATCH_NAME_MAX = 120
export const FOLDER_NAME_MAX = 60
export const BATCH_TAG_MAX = 30
export const BATCH_TAGS_MAX = 10
/** how many tags the tag filter accepts at once */
export const TAG_FILTER_MAX = 10

/** Whitespace runs -> one space, trimmed ("  Tết   2027 " -> "Tết 2027"). */
export function normalizeTag(raw: string): string {
  return raw.replace(/\s+/g, " ").trim()
}

/** Case-insensitive identity of a tag (same rule as lower() in the database). */
export function tagKey(tag: string): string {
  return normalizeTag(tag).toLowerCase()
}

/** Normalized, empties dropped, de-duplicated case-insensitively (the first spelling wins). Not capped. */
export function normalizeTags(list: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of list) {
    const tag = normalizeTag(raw)
    const key = tag.toLowerCase()
    if (!tag || seen.has(key)) continue
    seen.add(key)
    out.push(tag)
  }
  return out
}

/** Text typed / pasted into the tag input: "a, b; c" -> ["a", "b", "c"] (normalized, unique). */
export function splitTagInput(text: string): string[] {
  return normalizeTags(text.split(/[,;\n]/))
}

/**
 * Add typed / pasted tags to a list (tag input): a too-long tag adds nothing and returns an error; past the limit
 * the list is cut at BATCH_TAGS_MAX with an error. De-duplicated case-insensitively (the existing spelling wins).
 */
export function addTags(
  current: string[],
  typed: string
): { tags: string[]; error: string | null } {
  const incoming = splitTagInput(typed)
  if (incoming.some((tag) => tag.length > BATCH_TAG_MAX))
    return {
      tags: current,
      error: t.validation.tagTooLong(BATCH_TAG_MAX),
    }
  const merged = normalizeTags([...current, ...incoming])
  if (merged.length > BATCH_TAGS_MAX)
    return {
      tags: merged.slice(0, BATCH_TAGS_MAX),
      error: t.validation.tagsMax(BATCH_TAGS_MAX),
    }
  return { tags: merged, error: null }
}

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
  /** undefined = every folder, "none" = no folder, else a folder id */
  folder: z
    .union([z.literal(UNFILED_FOLDER), uuidSchema])
    .optional()
    .catch(undefined),
  /** batches that carry EVERY one of these tags (case-insensitive) */
  tags: z
    .array(z.string().max(200))
    .max(50)
    .optional()
    .catch(undefined)
    .transform((list) => {
      const tags = normalizeTags(list ?? [])
        .filter((tag) => tag.length <= BATCH_TAG_MAX)
        .slice(0, TAG_FILTER_MAX)
      return tags.length > 0 ? tags : undefined
    }),
  view: z.enum(LIBRARY_VIEWS).catch("grid"),
})
export type LibraryFilters = z.infer<typeof libraryFiltersSchema>

/** Does this filter set narrow the list (anything but scope / view)? */
export function hasActiveFilters(f: Partial<LibraryFilters>): boolean {
  return (
    (!!f.mode && f.mode !== "all") ||
    (!!f.status && f.status !== "all") ||
    !!f.q ||
    !!f.folder ||
    (f.tags?.length ?? 0) > 0
  )
}

/** Parse Next.js searchParams (string | string[] | undefined values). */
export function parseLibraryFilters(
  params: Record<string, string | string[] | undefined>
): LibraryFilters {
  const one = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v
  const tag = params.tag
  return libraryFiltersSchema.parse({
    mode: one(params.mode),
    status: one(params.status),
    scope: one(params.scope),
    q: one(params.q),
    folder: one(params.folder),
    tags: tag === undefined ? undefined : Array.isArray(tag) ? tag : [tag],
    view: one(params.view),
  })
}

/** URL query of a filter set (defaults omitted). Tags repeat: ?tag=a&tag=b. */
export function libraryFiltersQuery(f: Partial<LibraryFilters>): string {
  const p = new URLSearchParams()
  if (f.mode && f.mode !== "all") p.set("mode", f.mode)
  if (f.status && f.status !== "all") p.set("status", f.status)
  if (f.scope) p.set("scope", f.scope)
  if (f.q) p.set("q", f.q)
  if (f.folder) p.set("folder", f.folder)
  for (const tag of f.tags ?? []) p.append("tag", tag)
  if (f.view === "list") p.set("view", "list")
  const s = p.toString()
  return s ? `?${s}` : ""
}

export const loadMoreSchema = z.object({
  filters: libraryFiltersSchema,
  cursor: z.string().min(1).max(200),
})

export const batchIdSchema = z.object({ batchId: uuidSchema })

/** how many batches one bulk delete accepts (the selection on /library may hold more after "Xem thêm") */
export const BULK_DELETE_BATCHES_MAX = 100

/** Bulk delete on /library: 1..100 batch ids, de-duplicated (after lower-casing). */
export const batchIdsSchema = z.object({
  batchIds: z
    .array(uuidSchema)
    .min(1, { error: t.validation.batchIdsRequired })
    .max(BULK_DELETE_BATCHES_MAX, {
      error: t.validation.batchIdsMax(BULK_DELETE_BATCHES_MAX),
    })
    .transform((ids) => [...new Set(ids)]),
})

export const itemIdsSchema = z.object({
  itemIds: z
    .array(uuidSchema)
    .min(1)
    .max(BATCH_COUNT_MAX * 5),
})

/** Apply a logo preset to items; admins may override the position (free center) / opacity for this render only. */
export const applyLogoSchema = z.object({
  itemIds: z.array(uuidSchema).min(1).max(BATCH_COUNT_MAX),
  presetId: uuidSchema,
  override: z
    .object({
      x: z.number().min(0).max(1),
      y: z.number().min(0).max(1),
      opacity: logoPlacementSchema.shape.opacity,
    })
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

// ---------------------------------------------------------------------------------------------------------------
// Batch name / folder / tags ("Sửa thông tin lô", "Quản lý thư mục")
// ---------------------------------------------------------------------------------------------------------------

const v = t.validation

/** Custom batch name: whitespace collapsed + trimmed, empty = null (back to the default title). */
export const batchNameSchema = z
  .string()
  .max(1000)
  .nullable()
  .transform((s) => (s ?? "").replace(/\s+/g, " ").trim())
  .pipe(
    z.string().max(BATCH_NAME_MAX, { error: v.nameTooLong(BATCH_NAME_MAX) })
  )
  .transform((s) => (s ? s : null))

export const folderNameSchema = z
  .string({ error: v.folderNameRequired })
  .max(1000)
  .transform((s) => s.replace(/\s+/g, " ").trim())
  .pipe(
    z
      .string()
      .min(1, { error: v.folderNameRequired })
      .max(FOLDER_NAME_MAX, { error: v.folderNameTooLong(FOLDER_NAME_MAX) })
  )

/** Tags of a batch: normalized + de-duplicated (case-insensitive), then each 1..30 chars, at most 10. */
export const batchTagsSchema = z
  .array(z.string().max(1000))
  .max(100)
  .transform((list) => normalizeTags(list))
  .pipe(
    z
      .array(
        z.string().max(BATCH_TAG_MAX, { error: v.tagTooLong(BATCH_TAG_MAX) })
      )
      .max(BATCH_TAGS_MAX, { error: v.tagsMax(BATCH_TAGS_MAX) })
  )

export const updateBatchInfoSchema = z.object({
  batchId: uuidSchema,
  name: batchNameSchema,
  /** null = "Chưa phân loại" */
  folderId: uuidSchema.nullable(),
  tags: batchTagsSchema,
})
export type UpdateBatchInfoInput = z.infer<typeof updateBatchInfoSchema>

export const createFolderSchema = z.object({ name: folderNameSchema })

export const renameFolderSchema = z.object({
  folderId: uuidSchema,
  name: folderNameSchema,
})

export const folderIdSchema = z.object({ folderId: uuidSchema })
