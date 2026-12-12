// Library read models + library mutations (Thư viện + Tổng quan). Framework-free. Every read applies the visibility
// rule: admins see every batch, staff see their own, plus everyone's when the setting team_can_view is on. Mutations
// (delete batch / items) need the batch owner or an admin. Retry / cancel live in src/server/generation/batch-control.ts,
// logo versions in ./output-versions.ts. The "current" output of an item is its newest output_versions row (kind
// 'logo' = that row's files, kind 'plain' = back to the item's own files), or the item's own files when it has none.
// Name / folder / tags of a batch (and the shared folders) are managed in ./batch-organize.ts; the list here filters
// by them and returns them on every card.
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm"

import { logActivity, actorOf } from "@/server/audit/activity"
import { db, withTx, type DbOrTx, type Tx } from "@/server/db"
import {
  aiAccounts,
  assets,
  batchFolders,
  batchTags,
  backgrounds,
  characters,
  generationBatches,
  generationItems,
  logoPresets,
  outputVersions,
  promptTemplates,
  user,
} from "@/server/db/schema"
import type {
  AspectRatio,
  BatchStatus,
  GenerationMode,
  ItemStatus,
  ProviderPref,
} from "@/server/db/enums"
import {
  needsEditToRetry,
  WAITING_ACCOUNT_CODE,
  UNFILED_FOLDER,
  type LibraryFilters,
  type LibraryScope,
} from "@/lib/schemas/library"
import { library as t } from "@/lib/i18n/vi/library"
import { getBatchProducts } from "@/server/generation/batch-products"
import { cancelBatchInTx } from "@/server/generation/batch-control"
import { recomputeBatch } from "@/server/generation/batch-state"
import { getSetting } from "@/server/settings/app-settings"
import { deleteAsset } from "@/server/storage/media-store"

export interface LibraryViewer {
  id: string
  role: "admin" | "staff"
}

/** Viewer + what the audit log needs. */
export interface LibraryActor extends LibraryViewer {
  email: string
}

/** Safe, user-facing error of a library operation (Vietnamese message). */
export class LibraryError extends Error {
  constructor(
    readonly code:
      | "not_found"
      | "forbidden"
      | "invalid_state"
      | "no_master"
      | "preset_not_found"
      | "logo_missing"
      | "render_failed"
      | "folder_not_found"
      | "folder_exists",
    message: string
  ) {
    super(message)
    this.name = "LibraryError"
  }
}

export interface BatchCard {
  id: string
  mode: GenerationMode
  status: BatchStatus
  count: number
  doneCount: number
  failedCount: number
  createdAt: string
  ownerId: string | null
  ownerName: string | null
  templateName: string | null
  /** custom name ("Sửa thông tin lô"); the UI shows name ?? templateName ?? "Lô ảnh" (src/lib/batch-title.ts) */
  name: string | null
  folderId: string | null
  folderName: string | null
  /** sorted case-insensitively */
  tags: string[]
  /** thumb asset ids of the first (up to 4) finished images, by item order (current version) */
  thumbAssetIds: string[]
  /** the uploaded photo the batch started from (feedback: source, compose: product) */
  inputAssetId: string | null
  /** user note (feedback) or scene text (compose), for the card subtitle */
  note: string | null
  /** first failure of the batch (null when no item failed) */
  failure: BatchFailure | null
  /** owner or admin: may retry, cancel, delete, apply logos */
  canManage: boolean
}

export interface BatchFailure {
  errorCode: string | null
  /** Vietnamese reason of the first failed item */
  message: string
  /** content refused / no image: retrying the same request cannot help, the prompt or photo must change */
  editToRetry: boolean
}

export interface ItemVersionView {
  /** output_versions id of the first row that produced this file, or "plain" (the item's own output) */
  id: string
  kind: "plain" | "logo"
  presetName: string | null
  createdAt: string
  outputAssetId: string
  thumbAssetId: string | null
}

export interface BatchItemView {
  id: string
  idx: number
  status: ItemStatus
  provider: string | null
  /** worker / gateway code of a failure, or WAITING_ACCOUNT_CODE while the item waits for an AI account */
  errorCode: string | null
  /** Vietnamese failure reason (null while waiting for an account) */
  errorMessage: string | null
  /** worker's detail while the item waits for a free AI account (neutral state, not a failure; may be null) */
  waitingReason: string | null
  /** own ratio ("Tạo tiếp" / "Sửa và tạo lại" with another one); null = the batch's */
  aspect: AspectRatio | null
  /** final prompt sent to the AI (detail page only; null until the item started) */
  promptFinal?: string | null
  /** what "Sửa và tạo lại" starts from: the item's own prompt (detail page only) */
  prompt?: ItemPrompt
  /** current version */
  thumbAssetId: string | null
  outputAssetId: string | null
  width: number | null
  height: number | null
  /** camera-style file name of the current output */
  downloadName: string | null
  hasLogo: boolean
  /** "plain" or the output_versions id currently displayed */
  currentVersion: string
  /** distinct versions (plain first), only for finished items */
  versions: ItemVersionView[]
}

export interface BatchDetail extends BatchCard {
  aspect: AspectRatio
  providerPref: ProviderPref
  userNote: string | null
  sceneText: string | null
  templateId: string | null
  characterId: string | null
  characterName: string | null
  characterAssetId: string | null
  backgroundName: string | null
  backgroundAssetId: string | null
  sourceAssetId: string | null
  productAssetId: string | null
  /** compose: every product photo, in order (the first one is `productAssetId`) */
  products: { assetId: string; label: string | null }[]
  logoPresetName: string | null
  finishedAt: string | null
  items: BatchItemView[]
  /** "Tạo thêm ảnh" runs with an edited prompt, oldest first (the batch's own prompt is above) */
  extraPrompts: BatchExtraPrompt[]
  /** what "Tạo tiếp" starts from: the prompt and ratio of the newest image (edited ones, or the batch's) */
  nextPrompt: ItemPrompt
}

/** Template, text and ratio an image is made with (its own when edited, else the batch's). */
export interface ItemPrompt {
  templateId: string | null
  note: string
  scene: string
  aspect: AspectRatio
}

/** One edited prompt of "Tạo thêm ảnh" and the images (1-based numbers) made with it. */
export interface BatchExtraPrompt {
  templateId: string | null
  templateName: string | null
  note: string | null
  scene: string | null
  numbers: number[]
}

export interface BatchStatusItem {
  id: string
  idx: number
  status: ItemStatus
  provider: string | null
  errorCode: string | null
  errorMessage: string | null
  waitingReason: string | null
  /** own ratio; null / missing = the batch's */
  aspect?: AspectRatio | null
  thumbAssetId: string | null
  outputAssetId: string | null
  width?: number
  height?: number
}

/** GET /api/batches/[id]/status payload (team-brief contract). */
export interface BatchStatusPayload {
  id: string
  status: BatchStatus
  count: number
  doneCount: number
  failedCount: number
  finishedAt: string | null
  items: BatchStatusItem[]
}

export const TERMINAL_BATCH_STATUSES: readonly BatchStatus[] = [
  "done",
  "partial",
  "failed",
  "cancelled",
]
export const TERMINAL_ITEM_STATUSES: readonly ItemStatus[] = [
  "done",
  "failed",
  "cancelled",
]

/** errorCode the worker writes while an item waits for a free AI account (team brief). */
export { WAITING_ACCOUNT_CODE }

/** WHERE for the batches a viewer may see (null = no restriction). */
export function batchVisibility(
  viewer: LibraryViewer,
  teamCanView: boolean
): SQL | undefined {
  if (viewer.role === "admin" || teamCanView) return undefined
  return eq(generationBatches.ownerId, viewer.id)
}

async function visibilityNow(viewer: LibraryViewer, tx: DbOrTx) {
  if (viewer.role === "admin") return undefined
  return batchVisibility(viewer, await getSetting("team_can_view", tx))
}

/** Owner or admin may change a batch (view-only for teammates). */
export function canManageBatch(
  viewer: LibraryViewer,
  ownerId: string | null
): boolean {
  return viewer.role === "admin" || (!!ownerId && ownerId === viewer.id)
}

/** May this viewer pick "Của tôi / Cả đội"? (admins, or staff when the team may view) */
export async function canSeeTeam(
  viewer: LibraryViewer,
  tx: DbOrTx = db
): Promise<boolean> {
  return viewer.role === "admin" || (await getSetting("team_can_view", tx))
}

export function defaultScope(viewer: LibraryViewer): LibraryScope {
  return viewer.role === "admin" ? "all" : "mine"
}

/**
 * Split the worker's errorCode/errorMessage into a failure (code + reason) or a neutral wait for an AI account
 * (errorCode WAITING_ACCOUNT_CODE + the worker's own detail, null when it wrote none). The UI decides on the CODE,
 * never on the text.
 */
export function itemMessages(i: {
  status: string
  errorCode: string | null
  errorMessage: string | null
}): {
  errorCode: string | null
  errorMessage: string | null
  waitingReason: string | null
} {
  if (i.errorCode === WAITING_ACCOUNT_CODE && i.status === "queued") {
    return {
      errorCode: WAITING_ACCOUNT_CODE,
      errorMessage: null,
      waitingReason: i.errorMessage || null,
    }
  }
  if (i.status === "failed") {
    return {
      errorCode: i.errorCode,
      errorMessage: i.errorMessage || t.item.failedFallback,
      waitingReason: null,
    }
  }
  return { errorCode: null, errorMessage: null, waitingReason: null }
}

// ---------------------------------------------------------------------------------------------------------------
// Current output version
// ---------------------------------------------------------------------------------------------------------------

export interface LogoVersionConfig {
  presetId?: string | null
  presetName?: string | null
  logoAssetId?: string | null
  placement?: Record<string, unknown>
  /** WebP thumbnail rendered with the logo */
  thumbAssetId?: string | null
}

export interface CurrentOutput {
  kind: "plain" | "logo"
  /** output_versions id, null when the item has no version rows */
  versionId: string | null
  outputAssetId: string | null
  thumbAssetId: string | null
}

interface ItemFiles {
  id: string
  outputAssetId: string | null
  thumbAssetId: string | null
}

/** Newest output_versions row per item -> the files to display / download. */
export async function currentOutputs(
  items: ItemFiles[],
  tx: DbOrTx = db
): Promise<Map<string, CurrentOutput>> {
  const out = new Map<string, CurrentOutput>()
  for (const i of items) {
    out.set(i.id, {
      kind: "plain",
      versionId: null,
      outputAssetId: i.outputAssetId,
      thumbAssetId: i.thumbAssetId,
    })
  }
  const withOutput = items.filter((i) => i.outputAssetId).map((i) => i.id)
  if (withOutput.length === 0) return out
  const rows = await tx
    .selectDistinctOn([outputVersions.itemId], {
      id: outputVersions.id,
      itemId: outputVersions.itemId,
      kind: outputVersions.kind,
      outputAssetId: outputVersions.outputAssetId,
      logoConfig: outputVersions.logoConfig,
    })
    .from(outputVersions)
    .where(inArray(outputVersions.itemId, withOutput))
    .orderBy(
      outputVersions.itemId,
      desc(outputVersions.createdAt),
      desc(outputVersions.id)
    )
  for (const r of rows) {
    const base = out.get(r.itemId)
    if (!base) continue
    if (r.kind === "logo") {
      const cfg = (r.logoConfig ?? {}) as LogoVersionConfig
      out.set(r.itemId, {
        kind: "logo",
        versionId: r.id,
        outputAssetId: r.outputAssetId,
        thumbAssetId: cfg.thumbAssetId ?? base.thumbAssetId,
      })
    } else {
      out.set(r.itemId, { ...base, versionId: r.id })
    }
  }
  return out
}

/** Every distinct version of finished items (plain first, then logo versions oldest first). */
async function versionHistory(
  items: ItemFiles[],
  tx: DbOrTx
): Promise<Map<string, ItemVersionView[]>> {
  const out = new Map<string, ItemVersionView[]>()
  const ids = items.filter((i) => i.outputAssetId).map((i) => i.id)
  if (ids.length === 0) return out
  const rows = await tx
    .select({
      id: outputVersions.id,
      itemId: outputVersions.itemId,
      kind: outputVersions.kind,
      outputAssetId: outputVersions.outputAssetId,
      logoConfig: outputVersions.logoConfig,
      createdAt: outputVersions.createdAt,
    })
    .from(outputVersions)
    .where(
      and(inArray(outputVersions.itemId, ids), eq(outputVersions.kind, "logo"))
    )
    .orderBy(asc(outputVersions.createdAt), asc(outputVersions.id))
  for (const i of items) {
    if (!i.outputAssetId) continue
    out.set(i.id, [
      {
        id: "plain",
        kind: "plain",
        presetName: null,
        createdAt: "",
        outputAssetId: i.outputAssetId,
        thumbAssetId: i.thumbAssetId,
      },
    ])
  }
  for (const r of rows) {
    const list = out.get(r.itemId)
    if (!list || list.some((v) => v.outputAssetId === r.outputAssetId)) continue
    const cfg = (r.logoConfig ?? {}) as LogoVersionConfig
    list.push({
      id: r.id,
      kind: "logo",
      presetName: cfg.presetName ?? null,
      createdAt: r.createdAt.toISOString(),
      outputAssetId: r.outputAssetId,
      thumbAssetId: cfg.thumbAssetId ?? null,
    })
  }
  return out
}

// ---------------------------------------------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------------------------------------------

const cardColumns = {
  id: generationBatches.id,
  mode: generationBatches.mode,
  status: generationBatches.status,
  count: generationBatches.count,
  doneCount: generationBatches.doneCount,
  failedCount: generationBatches.failedCount,
  createdAt: generationBatches.createdAt,
  ownerId: generationBatches.ownerId,
  ownerName: user.name,
  templateName: promptTemplates.name,
  name: generationBatches.name,
  folderId: generationBatches.folderId,
  folderName: batchFolders.name,
  sourceAssetId: generationBatches.sourceAssetId,
  productAssetId: generationBatches.productAssetId,
  userNote: generationBatches.userNote,
  sceneText: generationBatches.sceneText,
}

type CardRow = {
  id: string
  mode: string
  status: string
  count: number
  doneCount: number
  failedCount: number
  createdAt: Date
  ownerId: string | null
  ownerName: string | null
  templateName: string | null
  name: string | null
  folderId: string | null
  folderName: string | null
  sourceAssetId: string | null
  productAssetId: string | null
  userNote: string | null
  sceneText: string | null
}

function toCard(
  viewer: LibraryViewer,
  r: CardRow,
  thumbs: string[],
  tags: string[],
  failure: BatchFailure | null = null
): BatchCard {
  return {
    id: r.id,
    mode: r.mode as GenerationMode,
    status: r.status as BatchStatus,
    count: r.count,
    doneCount: r.doneCount,
    failedCount: r.failedCount,
    createdAt: r.createdAt.toISOString(),
    ownerId: r.ownerId,
    ownerName: r.ownerName,
    templateName: r.templateName,
    name: r.name,
    folderId: r.folderId,
    folderName: r.folderName,
    tags,
    thumbAssetIds: thumbs,
    inputAssetId: r.sourceAssetId ?? r.productAssetId,
    note: r.userNote?.trim() || r.sceneText?.trim() || null,
    failure,
    canManage: canManageBatch(viewer, r.ownerId),
  }
}

/** Tags of each batch, sorted case-insensitively. */
export async function tagsOfBatches(
  batchIds: string[],
  tx: DbOrTx = db
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>()
  if (batchIds.length === 0) return out
  const rows = await tx
    .select({ batchId: batchTags.batchId, tag: batchTags.tag })
    .from(batchTags)
    .where(inArray(batchTags.batchId, batchIds))
    .orderBy(asc(sql`lower(${batchTags.tag})`), asc(batchTags.tag))
  for (const r of rows) {
    const list = out.get(r.batchId) ?? []
    list.push(r.tag)
    out.set(r.batchId, list)
  }
  return out
}

/** First failed item (by order) of each batch that has failures: the reason a card shows. */
async function firstFailures(
  batchIds: string[],
  tx: DbOrTx
): Promise<Map<string, BatchFailure>> {
  const out = new Map<string, BatchFailure>()
  if (batchIds.length === 0) return out
  const rows = await tx
    .selectDistinctOn([generationItems.batchId], {
      batchId: generationItems.batchId,
      status: generationItems.status,
      errorCode: generationItems.errorCode,
      errorMessage: generationItems.errorMessage,
    })
    .from(generationItems)
    .where(
      and(
        inArray(generationItems.batchId, batchIds),
        eq(generationItems.status, "failed")
      )
    )
    .orderBy(asc(generationItems.batchId), asc(generationItems.idx))
  for (const r of rows) {
    const m = itemMessages(r)
    out.set(r.batchId, {
      errorCode: m.errorCode,
      message: m.errorMessage ?? t.item.failedFallback,
      editToRetry: needsEditToRetry(m.errorCode),
    })
  }
  return out
}

async function firstThumbs(
  batchIds: string[],
  tx: DbOrTx
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>()
  if (batchIds.length === 0) return out
  const rows = await tx
    .select({
      id: generationItems.id,
      batchId: generationItems.batchId,
      thumbAssetId: generationItems.thumbAssetId,
      outputAssetId: generationItems.outputAssetId,
    })
    .from(generationItems)
    .where(
      and(
        inArray(generationItems.batchId, batchIds),
        eq(generationItems.status, "done"),
        sql`${generationItems.thumbAssetId} is not null`,
        // the first 4 per batch is all a card shows
        sql`${generationItems.idx} < 12`
      )
    )
    .orderBy(asc(generationItems.batchId), asc(generationItems.idx))
  const picked: typeof rows = []
  const perBatch = new Map<string, number>()
  for (const r of rows) {
    const n = perBatch.get(r.batchId) ?? 0
    if (n >= 4) continue
    perBatch.set(r.batchId, n + 1)
    picked.push(r)
  }
  const current = await currentOutputs(picked, tx)
  for (const r of picked) {
    const thumb = current.get(r.id)?.thumbAssetId ?? r.thumbAssetId
    if (!thumb) continue
    const list = out.get(r.batchId) ?? []
    list.push(thumb)
    out.set(r.batchId, list)
  }
  return out
}

const STATUS_GROUPS: Record<
  Exclude<LibraryFilters["status"], "all">,
  BatchStatus[]
> = {
  running: ["queued", "running"],
  done: ["done"],
  error: ["partial", "failed"],
  cancelled: ["cancelled"],
}

/**
 * Opaque keyset cursor: "<createdAt>|<id>". createdAt keeps the database's MICROSECOND precision (cursorTimeSql):
 * a millisecond ISO string would sort before the row it came from and repeat / skip rows at a page boundary.
 */
export function encodeCursor(card: { createdAt: string; id: string }): string {
  return `${card.createdAt}|${card.id}`
}

/** UTC ISO timestamp with microseconds, e.g. 2026-12-09T10:11:12.123456Z */
const CURSOR_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/

export function decodeCursor(
  cursor: string
): { createdAt: string; id: string } | null {
  const [ts, id] = cursor.split("|")
  if (!ts || !id || !/^[0-9a-f-]{36}$/i.test(id)) return null
  if (!CURSOR_TIME_RE.test(ts) || Number.isNaN(new Date(ts).getTime()))
    return null
  return { createdAt: ts, id }
}

/** created_at of a batch as a full-precision UTC string for the cursor */
const cursorTimeSql = sql<string>`to_char(${generationBatches.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`)
}

export interface ListBatchesOptions {
  limit?: number
  filters?: Partial<LibraryFilters>
  /** from a previous page's nextCursor */
  cursor?: string | null
}

export interface BatchPage {
  items: BatchCard[]
  nextCursor: string | null
}

/** Newest batches first (soft-deleted ones excluded), filtered + keyset-paged. */
export async function listBatchPage(
  viewer: LibraryViewer,
  opts: ListBatchesOptions = {},
  tx: DbOrTx = db
): Promise<BatchPage> {
  const limit = Math.max(1, Math.min(opts.limit ?? 30, 100))
  const f = opts.filters ?? {}
  const conds: (SQL | undefined)[] = [
    isNull(generationBatches.deletedAt),
    await visibilityNow(viewer, tx),
  ]
  if (f.mode && f.mode !== "all") conds.push(eq(generationBatches.mode, f.mode))
  if (f.status && f.status !== "all")
    conds.push(inArray(generationBatches.status, STATUS_GROUPS[f.status]))
  const scope = f.scope ?? defaultScope(viewer)
  if (scope === "mine") conds.push(eq(generationBatches.ownerId, viewer.id))
  if (f.folder === UNFILED_FOLDER)
    conds.push(isNull(generationBatches.folderId))
  else if (f.folder) conds.push(eq(generationBatches.folderId, f.folder))
  // every selected tag must be on the batch (case-insensitive)
  for (const tag of f.tags ?? []) {
    conds.push(
      exists(
        tx
          .select({ one: sql`1` })
          .from(batchTags)
          .where(
            and(
              eq(batchTags.batchId, generationBatches.id),
              sql`lower(${batchTags.tag}) = lower(${tag})`
            )
          )
      )
    )
  }
  if (f.q) {
    const like = `%${escapeLike(f.q)}%`
    conds.push(
      or(
        ilike(generationBatches.name, like),
        ilike(promptTemplates.name, like),
        ilike(generationBatches.userNote, like),
        ilike(generationBatches.sceneText, like)
      )
    )
  }
  const cur = opts.cursor ? decodeCursor(opts.cursor) : null
  if (cur) {
    conds.push(
      sql`(${generationBatches.createdAt}, ${generationBatches.id}) < (${cur.createdAt}::timestamptz, ${cur.id}::uuid)`
    )
  }
  const rows = await tx
    .select({ ...cardColumns, cursorTime: cursorTimeSql })
    .from(generationBatches)
    .leftJoin(user, eq(user.id, generationBatches.ownerId))
    .leftJoin(
      promptTemplates,
      eq(promptTemplates.id, generationBatches.templateId)
    )
    .leftJoin(batchFolders, eq(batchFolders.id, generationBatches.folderId))
    .where(and(...conds))
    .orderBy(desc(generationBatches.createdAt), desc(generationBatches.id))
    .limit(limit + 1)
  const page = rows.slice(0, limit)
  const thumbs = await firstThumbs(
    page.map((r) => r.id),
    tx
  )
  const failures = await firstFailures(
    page.filter((r) => r.failedCount > 0).map((r) => r.id),
    tx
  )
  const tags = await tagsOfBatches(
    page.map((r) => r.id),
    tx
  )
  const items = page.map((r) =>
    toCard(
      viewer,
      r,
      thumbs.get(r.id) ?? [],
      tags.get(r.id) ?? [],
      failures.get(r.id) ?? null
    )
  )
  const last = page[page.length - 1]
  return {
    items,
    nextCursor:
      rows.length > limit && last
        ? encodeCursor({ createdAt: last.cursorTime, id: last.id })
        : null,
  }
}

/**
 * Newest batches first, every batch the viewer may see (Tổng quan "Lô gần đây").
 * Kept for the overview page: no owner scope by default.
 */
export async function listBatches(
  viewer: LibraryViewer,
  opts: ListBatchesOptions = {},
  tx: DbOrTx = db
): Promise<BatchCard[]> {
  const page = await listBatchPage(
    viewer,
    { ...opts, filters: { scope: "all", ...opts.filters } },
    tx
  )
  return page.items
}

// ---------------------------------------------------------------------------------------------------------------
// One batch
// ---------------------------------------------------------------------------------------------------------------

/** The batch row when the viewer may see it (not deleted), else null. */
export async function findVisibleBatch(
  viewer: LibraryViewer,
  batchId: string,
  tx: DbOrTx = db
) {
  const [row] = await tx
    .select({
      id: generationBatches.id,
      ownerId: generationBatches.ownerId,
      status: generationBatches.status,
      count: generationBatches.count,
      doneCount: generationBatches.doneCount,
      failedCount: generationBatches.failedCount,
      createdAt: generationBatches.createdAt,
      finishedAt: generationBatches.finishedAt,
      templateName: promptTemplates.name,
      name: generationBatches.name,
      folderId: generationBatches.folderId,
    })
    .from(generationBatches)
    .leftJoin(
      promptTemplates,
      eq(promptTemplates.id, generationBatches.templateId)
    )
    .where(
      and(
        eq(generationBatches.id, batchId),
        isNull(generationBatches.deletedAt),
        await visibilityNow(viewer, tx)
      )
    )
    .limit(1)
  return row ?? null
}

const itemColumns = {
  id: generationItems.id,
  idx: generationItems.idx,
  status: generationItems.status,
  provider: generationItems.provider,
  errorCode: generationItems.errorCode,
  errorMessage: generationItems.errorMessage,
  aspect: generationItems.aspect,
  thumbAssetId: generationItems.thumbAssetId,
  outputAssetId: generationItems.outputAssetId,
}

async function assetFacts(
  ids: string[],
  tx: DbOrTx
): Promise<
  Map<
    string,
    { width: number | null; height: number | null; downloadName: string | null }
  >
> {
  const out = new Map<
    string,
    { width: number | null; height: number | null; downloadName: string | null }
  >()
  if (ids.length === 0) return out
  const rows = await tx
    .select({
      id: assets.id,
      width: assets.width,
      height: assets.height,
      downloadName: assets.downloadName,
    })
    .from(assets)
    .where(inArray(assets.id, ids))
  for (const r of rows) out.set(r.id, r)
  return out
}

/** Polling payload of GET /api/batches/[id]/status, or null when not visible. Small: no versions, no prompts. */
export async function getBatchStatus(
  viewer: LibraryViewer,
  batchId: string,
  tx: DbOrTx = db
): Promise<BatchStatusPayload | null> {
  const batch = await findVisibleBatch(viewer, batchId, tx)
  if (!batch) return null
  const items = await tx
    .select(itemColumns)
    .from(generationItems)
    .where(eq(generationItems.batchId, batchId))
    .orderBy(asc(generationItems.idx))
  const current = await currentOutputs(items, tx)
  const facts = await assetFacts(
    [...current.values()]
      .map((c) => c.outputAssetId)
      .filter((x): x is string => !!x),
    tx
  )
  return {
    id: batch.id,
    status: batch.status as BatchStatus,
    count: batch.count,
    doneCount: batch.doneCount,
    failedCount: batch.failedCount,
    finishedAt: batch.finishedAt ? batch.finishedAt.toISOString() : null,
    items: items.map((i) => {
      const cur = current.get(i.id)!
      const done = i.status === "done"
      const fact = cur.outputAssetId ? facts.get(cur.outputAssetId) : undefined
      return {
        id: i.id,
        idx: i.idx,
        status: i.status as ItemStatus,
        provider: i.provider,
        ...itemMessages(i),
        aspect: i.aspect as AspectRatio | null,
        thumbAssetId: done ? cur.thumbAssetId : null,
        outputAssetId: done ? cur.outputAssetId : null,
        ...(done && fact?.width ? { width: fact.width } : {}),
        ...(done && fact?.height ? { height: fact.height } : {}),
      }
    }),
  }
}

/** One batch with its items, or null when it does not exist / is deleted / is not visible to the viewer. */
export async function getBatchDetail(
  viewer: LibraryViewer,
  batchId: string,
  tx: DbOrTx = db
): Promise<BatchDetail | null> {
  const [row] = await tx
    .select({
      ...cardColumns,
      aspect: generationBatches.aspect,
      providerPref: generationBatches.providerPref,
      templateId: generationBatches.templateId,
      characterId: generationBatches.characterId,
      backgroundId: generationBatches.backgroundId,
      logoPresetId: generationBatches.logoPresetId,
      finishedAt: generationBatches.finishedAt,
    })
    .from(generationBatches)
    .leftJoin(user, eq(user.id, generationBatches.ownerId))
    .leftJoin(
      promptTemplates,
      eq(promptTemplates.id, generationBatches.templateId)
    )
    .leftJoin(batchFolders, eq(batchFolders.id, generationBatches.folderId))
    .where(
      and(
        eq(generationBatches.id, batchId),
        isNull(generationBatches.deletedAt),
        await visibilityNow(viewer, tx)
      )
    )
    .limit(1)
  if (!row) return null
  const [character] = row.characterId
    ? await tx
        .select({ name: characters.name, assetId: characters.assetId })
        .from(characters)
        .where(eq(characters.id, row.characterId))
        .limit(1)
    : []
  const [background] = row.backgroundId
    ? await tx
        .select({ name: backgrounds.name, assetId: backgrounds.assetId })
        .from(backgrounds)
        .where(eq(backgrounds.id, row.backgroundId))
        .limit(1)
    : []
  const [preset] = row.logoPresetId
    ? await tx
        .select({ name: logoPresets.name })
        .from(logoPresets)
        .where(eq(logoPresets.id, row.logoPresetId))
        .limit(1)
    : []
  const items = await tx
    .select({
      ...itemColumns,
      promptFinal: generationItems.promptFinal,
      promptOverride: generationItems.promptOverride,
      itemTemplateId: generationItems.templateId,
      itemUserNote: generationItems.userNote,
      itemSceneText: generationItems.sceneText,
    })
    .from(generationItems)
    .where(eq(generationItems.batchId, batchId))
    .orderBy(asc(generationItems.idx))
  const current = await currentOutputs(items, tx)
  const history = await versionHistory(
    items.filter((i) => i.status === "done"),
    tx
  )
  const facts = await assetFacts(
    [...current.values()]
      .map((c) => c.outputAssetId)
      .filter((x): x is string => !!x),
    tx
  )
  const views: BatchItemView[] = items.map((i) => {
    const cur = current.get(i.id)!
    const done = i.status === "done"
    const fact = cur.outputAssetId ? facts.get(cur.outputAssetId) : undefined
    return {
      id: i.id,
      idx: i.idx,
      status: i.status as ItemStatus,
      provider: i.provider,
      ...itemMessages(i),
      aspect: i.aspect as AspectRatio | null,
      promptFinal: i.promptFinal ?? null,
      prompt: i.promptOverride
        ? {
            templateId: i.itemTemplateId,
            note: i.itemUserNote ?? "",
            scene: i.itemSceneText ?? "",
            aspect: (i.aspect ?? row.aspect) as AspectRatio,
          }
        : {
            templateId: row.templateId,
            note: row.userNote ?? "",
            scene: row.sceneText ?? "",
            aspect: (i.aspect ?? row.aspect) as AspectRatio,
          },
      thumbAssetId: done ? cur.thumbAssetId : null,
      outputAssetId: done ? cur.outputAssetId : null,
      width: fact?.width ?? null,
      height: fact?.height ?? null,
      downloadName: fact?.downloadName ?? null,
      hasLogo: done && cur.kind === "logo",
      currentVersion:
        cur.kind === "logo" && cur.versionId ? cur.versionId : "plain",
      versions: done ? (history.get(i.id) ?? []) : [],
    }
  })
  // map the current logo version id onto the first row that produced the same file (history is de-duplicated)
  for (const v of views) {
    if (v.currentVersion === "plain") continue
    const same = v.versions.find((h) => h.outputAssetId === v.outputAssetId)
    if (same) v.currentVersion = same.id
  }
  const { extraPrompts, newest } = await batchPrompts(batchId, tx)
  const thumbs = views
    .filter((i) => i.status === "done" && i.thumbAssetId)
    .slice(0, 4)
    .map((i) => i.thumbAssetId!)
  const firstFailed = views.find((v) => v.status === "failed")
  const tags = (await tagsOfBatches([batchId], tx)).get(batchId) ?? []
  const products = await getBatchProducts(batchId, tx)
  return {
    ...toCard(
      viewer,
      row,
      thumbs,
      tags,
      firstFailed
        ? {
            errorCode: firstFailed.errorCode,
            message: firstFailed.errorMessage ?? t.item.failedFallback,
            editToRetry: needsEditToRetry(firstFailed.errorCode),
          }
        : null
    ),
    aspect: row.aspect as AspectRatio,
    providerPref: row.providerPref as ProviderPref,
    userNote: row.userNote,
    sceneText: row.sceneText,
    templateId: row.templateId,
    characterId: row.characterId,
    characterName: character?.name ?? null,
    characterAssetId: character?.assetId ?? null,
    backgroundName: background?.name ?? null,
    backgroundAssetId: background?.assetId ?? null,
    sourceAssetId: row.sourceAssetId,
    productAssetId: row.productAssetId,
    products: products.map((p) => ({ assetId: p.assetId, label: p.label })),
    logoPresetName: preset?.name ?? null,
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
    items: views,
    extraPrompts,
    nextPrompt: {
      ...(newest?.promptOverride
        ? {
            templateId: newest.templateId,
            note: newest.userNote ?? "",
            scene: newest.sceneText ?? "",
          }
        : {
            templateId: row.templateId,
            note: row.userNote ?? "",
            scene: row.sceneText ?? "",
          }),
      aspect: (newest?.aspect ?? row.aspect) as AspectRatio,
    },
  }
}

/** Edited prompts of "Tạo thêm ảnh" (grouped, oldest first) + the newest item's own prompt. */
async function batchPrompts(batchId: string, tx: DbOrTx) {
  const rows = await tx
    .select({
      idx: generationItems.idx,
      promptOverride: generationItems.promptOverride,
      templateId: generationItems.templateId,
      templateName: promptTemplates.name,
      userNote: generationItems.userNote,
      sceneText: generationItems.sceneText,
      aspect: generationItems.aspect,
    })
    .from(generationItems)
    .leftJoin(
      promptTemplates,
      eq(promptTemplates.id, generationItems.templateId)
    )
    .where(eq(generationItems.batchId, batchId))
    .orderBy(asc(generationItems.idx))
  const groups = new Map<string, BatchExtraPrompt>()
  for (const r of rows) {
    if (!r.promptOverride) continue
    const key = JSON.stringify([r.templateId, r.userNote, r.sceneText])
    const g = groups.get(key)
    if (g) g.numbers.push(r.idx + 1)
    else
      groups.set(key, {
        templateId: r.templateId,
        templateName: r.templateName,
        note: r.userNote,
        scene: r.sceneText,
        numbers: [r.idx + 1],
      })
  }
  return { extraPrompts: [...groups.values()], newest: rows.at(-1) ?? null }
}

/** Templates "Tạo thêm ảnh" may switch to: same mode, active (admins: all), plus the batch's own even when off. */
export async function listExtendTemplates(
  viewer: LibraryViewer,
  mode: GenerationMode,
  keepIds: (string | null)[],
  tx: DbOrTx = db
): Promise<ExtendTemplateOption[]> {
  const keep = keepIds.filter((v): v is string => !!v)
  const rows = await tx
    .select({
      id: promptTemplates.id,
      name: promptTemplates.name,
      active: promptTemplates.active,
      variationCount: sql<number>`coalesce(cardinality(${promptTemplates.variations}), 0)::int`,
    })
    .from(promptTemplates)
    .where(
      and(
        eq(promptTemplates.mode, mode),
        viewer.role === "admin"
          ? undefined
          : keep.length > 0
            ? or(
                eq(promptTemplates.active, true),
                inArray(promptTemplates.id, keep)
              )
            : eq(promptTemplates.active, true)
      )
    )
    .orderBy(
      desc(promptTemplates.active),
      asc(promptTemplates.sort),
      asc(promptTemplates.name)
    )
  return rows
}

export interface ExtendTemplateOption {
  id: string
  name: string
  active: boolean
  variationCount: number
}

// ---------------------------------------------------------------------------------------------------------------
// Download (zip)
// ---------------------------------------------------------------------------------------------------------------

export interface DownloadEntry {
  itemId: string
  idx: number
  assetId: string
  /** de-duplicated file name inside the zip */
  name: string
  /** capture time written in EXIF when known (zip entry mtime) */
  mtime: Date
}

/** "IMG_1.jpg", "IMG_1_2.jpg", ... - unique names (case-insensitive), extension kept. */
export function uniqueNames(names: string[]): string[] {
  const used = new Set<string>()
  return names.map((name) => {
    const dot = name.lastIndexOf(".")
    const stem = dot > 0 ? name.slice(0, dot) : name
    const ext = dot > 0 ? name.slice(dot) : ""
    let candidate = name
    for (let n = 2; used.has(candidate.toLowerCase()); n++) {
      candidate = `${stem}_${n}${ext}`
    }
    used.add(candidate.toLowerCase())
    return candidate
  })
}

/** ASCII file-system-safe slug of a template name ("Feedback mỹ phẩm" -> "feedback-my-pham"). */
export function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "")
}

/** "<slug of the batch name or template>-YYYYMMDD-HHmm.zip" in APP_TIMEZONE. */
export function zipFileName(
  templateName: string | null,
  createdAt: Date,
  timeZone = process.env.APP_TIMEZONE || "Asia/Ho_Chi_Minh"
): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .formatToParts(createdAt)
      .map((p) => [p.type, p.value])
  )
  const stamp = `${parts.year}${parts.month}${parts.day}-${parts.hour === "24" ? "00" : parts.hour}${parts.minute}`
  const slug = (templateName && slugify(templateName)) || "lo-anh"
  return `${slug}-${stamp}.zip`
}

/**
 * Output JPGs (current version) of the requested finished items of a visible batch. Never master / raw / thumbs.
 * `itemIds` empty = every finished image. null = batch not visible.
 */
export async function getDownloadEntries(
  viewer: LibraryViewer,
  batchId: string,
  itemIds: string[],
  tx: DbOrTx = db
): Promise<{ zipName: string; entries: DownloadEntry[] } | null> {
  const batch = await findVisibleBatch(viewer, batchId, tx)
  if (!batch) return null
  const items = await tx
    .select({
      id: generationItems.id,
      idx: generationItems.idx,
      outputAssetId: generationItems.outputAssetId,
      thumbAssetId: generationItems.thumbAssetId,
      exif: generationItems.exif,
    })
    .from(generationItems)
    .where(
      and(
        eq(generationItems.batchId, batchId),
        eq(generationItems.status, "done"),
        itemIds.length > 0 ? inArray(generationItems.id, itemIds) : undefined
      )
    )
    .orderBy(asc(generationItems.idx))
  const current = await currentOutputs(items, tx)
  const assetIds = items
    .map((i) => current.get(i.id)?.outputAssetId)
    .filter((x): x is string => !!x)
  const files =
    assetIds.length === 0
      ? []
      : await tx
          .select({
            id: assets.id,
            kind: assets.kind,
            mime: assets.mime,
            downloadName: assets.downloadName,
            createdAt: assets.createdAt,
          })
          .from(assets)
          .where(and(inArray(assets.id, assetIds), isNull(assets.deletedAt)))
  const byId = new Map(files.map((f) => [f.id, f]))
  const picked: Omit<DownloadEntry, "name">[] = []
  const names: string[] = []
  for (const i of items) {
    const assetId = current.get(i.id)?.outputAssetId
    const file = assetId ? byId.get(assetId) : undefined
    // only exported JPGs: a master / raw / thumb id can never end up here
    if (
      !assetId ||
      !file ||
      file.kind !== "output" ||
      file.mime !== "image/jpeg"
    )
      continue
    const taken = (i.exif as { takenAt?: unknown } | null)?.takenAt
    const takenAt = typeof taken === "string" ? new Date(taken) : null
    picked.push({
      itemId: i.id,
      idx: i.idx,
      assetId,
      mtime:
        takenAt && !Number.isNaN(takenAt.getTime()) ? takenAt : file.createdAt,
    })
    names.push(
      file.downloadName || `IMG_${String(i.idx + 1).padStart(2, "0")}.jpg`
    )
  }
  const unique = uniqueNames(names)
  return {
    zipName: zipFileName(batch.name ?? batch.templateName, batch.createdAt),
    entries: picked.map((p, n) => ({ ...p, name: unique[n]! })),
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------------------------------------------

/** The batch (visible + manageable by the actor) or a LibraryError. */
export async function requireManagedBatch(
  actor: LibraryViewer,
  batchId: string,
  tx: DbOrTx = db
) {
  const batch = await findVisibleBatch(actor, batchId, tx)
  if (!batch) throw new LibraryError("not_found", t.errors.notFound)
  if (!canManageBatch(actor, batch.ownerId))
    throw new LibraryError("forbidden", t.errors.notManageable)
  return batch
}

/** Items (with their batch) the actor may change; throws when any id is unknown, invisible or not manageable. */
export async function requireManagedItems(
  actor: LibraryViewer,
  itemIds: string[],
  tx: DbOrTx = db
) {
  const ids = [...new Set(itemIds)]
  const rows = await tx
    .select({
      id: generationItems.id,
      idx: generationItems.idx,
      batchId: generationItems.batchId,
      status: generationItems.status,
      ownerId: generationBatches.ownerId,
      deletedAt: generationBatches.deletedAt,
      outputAssetId: generationItems.outputAssetId,
      thumbAssetId: generationItems.thumbAssetId,
      masterAssetId: generationItems.masterAssetId,
      rawAssetId: generationItems.rawAssetId,
      batchCreatedAt: generationBatches.createdAt,
      exif: generationItems.exif,
    })
    .from(generationItems)
    .innerJoin(
      generationBatches,
      eq(generationBatches.id, generationItems.batchId)
    )
    .where(inArray(generationItems.id, ids))
  const visible = await visibilityNow(actor, tx)
  if (visible) {
    // staff without team view: only their own batches exist for them
    if (rows.some((r) => r.ownerId !== actor.id))
      throw new LibraryError("not_found", t.errors.itemNotFound)
  }
  if (rows.length !== ids.length || rows.some((r) => r.deletedAt))
    throw new LibraryError("not_found", t.errors.itemNotFound)
  if (rows.some((r) => !canManageBatch(actor, r.ownerId)))
    throw new LibraryError("forbidden", t.errors.notManageable)
  return rows
}

/** Every asset id produced for these items (raw, master, output, thumb + version files). */
async function generatedAssetIds(
  items: {
    id: string
    rawAssetId: string | null
    masterAssetId: string | null
    outputAssetId: string | null
    thumbAssetId: string | null
  }[],
  tx: DbOrTx
): Promise<string[]> {
  const ids = new Set<string>()
  for (const i of items) {
    for (const a of [
      i.rawAssetId,
      i.masterAssetId,
      i.outputAssetId,
      i.thumbAssetId,
    ])
      if (a) ids.add(a)
  }
  if (items.length > 0) {
    const versions = await tx
      .select({
        outputAssetId: outputVersions.outputAssetId,
        logoConfig: outputVersions.logoConfig,
      })
      .from(outputVersions)
      .where(
        inArray(
          outputVersions.itemId,
          items.map((i) => i.id)
        )
      )
    for (const v of versions) {
      ids.add(v.outputAssetId)
      const thumb = (v.logoConfig as LogoVersionConfig | null)?.thumbAssetId
      if (thumb) ids.add(thumb)
    }
  }
  return [...ids]
}

/**
 * Soft delete a batch (deleted_at) and its generated files (the media-cleanup job removes them later). Uploaded inputs
 * (ảnh gốc, đồ vật, mask) are kept: they may be reused. Running batches must be cancelled first (the action does it).
 */
export async function deleteBatch(
  actor: LibraryActor,
  batchId: string
): Promise<{ deletedImages: number }> {
  return withTx((tx) => deleteBatchInTx(actor, batchId, tx))
}

/** deleteBatch inside the caller's transaction (one activity log entry per batch). */
async function deleteBatchInTx(
  actor: LibraryActor,
  batchId: string,
  tx: Tx
): Promise<{ deletedImages: number }> {
  const batch = await requireManagedBatch(actor, batchId, tx)
  const items = await tx
    .select({
      id: generationItems.id,
      rawAssetId: generationItems.rawAssetId,
      masterAssetId: generationItems.masterAssetId,
      outputAssetId: generationItems.outputAssetId,
      thumbAssetId: generationItems.thumbAssetId,
    })
    .from(generationItems)
    .where(eq(generationItems.batchId, batchId))
  for (const id of await generatedAssetIds(items, tx)) await deleteAsset(id, tx)
  await tx
    .update(generationBatches)
    .set({ deletedAt: new Date() })
    .where(eq(generationBatches.id, batchId))
  await logActivity(tx, {
    actor: actorOf(actor),
    action: "batch.delete",
    target: {
      type: "generation_batch",
      id: batchId,
      label: batch.name ?? batch.templateName,
    },
    metadata: {
      count: batch.count,
      doneCount: batch.doneCount,
      status: batch.status,
    },
  })
  return { deletedImages: batch.doneCount }
}

/**
 * Bulk delete (/library selection), all-or-nothing in ONE transaction: the batch rows are locked (id order, so two
 * bulk deletes cannot deadlock), every batch must pass requireManagedBatch (else a LibraryError with a "nothing was
 * deleted" message and the transaction rolls back), running batches are cancelled first (same as cancelBatch), then
 * each batch is deleted exactly like deleteBatch (files soft deleted, one "batch.delete" activity entry per batch).
 */
export async function deleteBatches(
  actor: LibraryActor,
  batchIds: string[]
): Promise<{ deleted: number; cancelled: number; deletedImages: number }> {
  const ids = [...new Set(batchIds)].sort()
  if (ids.length === 0) return { deleted: 0, cancelled: 0, deletedImages: 0 }
  return withTx(async (tx) => {
    await tx
      .select({ id: generationBatches.id })
      .from(generationBatches)
      .where(inArray(generationBatches.id, ids))
      .orderBy(asc(generationBatches.id))
      .for("update")
    const batches = []
    for (const id of ids) {
      try {
        batches.push(await requireManagedBatch(actor, id, tx))
      } catch (e) {
        if (e instanceof LibraryError)
          throw new LibraryError(
            e.code,
            e.code === "forbidden"
              ? t.errors.bulkNotManageable
              : t.errors.bulkNotFound
          )
        throw e
      }
    }
    let cancelled = 0
    for (const b of batches) {
      if (TERMINAL_BATCH_STATUSES.includes(b.status as BatchStatus)) continue
      await cancelBatchInTx(tx, b.id, actor)
      cancelled++
    }
    let deletedImages = 0
    for (const b of batches)
      deletedImages += (await deleteBatchInTx(actor, b.id, tx)).deletedImages
    return { deleted: batches.length, cancelled, deletedImages }
  })
}

/**
 * Remove finished / failed / cancelled items from their batch: the item rows go (versions cascade), their files are
 * soft deleted, the batch counters shrink. A batch left without items is soft deleted.
 */
export async function deleteItems(
  actor: LibraryActor,
  itemIds: string[]
): Promise<{ deleted: number; batchIds: string[]; deletedBatchIds: string[] }> {
  return withTx(async (tx) => {
    const rows = await requireManagedItems(actor, itemIds, tx)
    if (
      rows.some((r) => !TERMINAL_ITEM_STATUSES.includes(r.status as ItemStatus))
    )
      throw new LibraryError("invalid_state", t.errors.itemsBusy)
    for (const id of await generatedAssetIds(rows, tx))
      await deleteAsset(id, tx)
    await tx.delete(generationItems).where(
      inArray(
        generationItems.id,
        rows.map((r) => r.id)
      )
    )
    const batchIds = [...new Set(rows.map((r) => r.batchId))]
    const deletedBatchIds: string[] = []
    for (const batchId of batchIds) {
      // row lock before counting (same lock recomputeBatch takes): the runner cannot change the batch meanwhile
      await tx
        .select({ id: generationBatches.id })
        .from(generationBatches)
        .where(eq(generationBatches.id, batchId))
        .for("update")
      const [left] = await tx
        .select({
          total: count(),
          done: sql<number>`count(*) filter (where ${generationItems.status} = 'done')`.mapWith(
            Number
          ),
          failed:
            sql<number>`count(*) filter (where ${generationItems.status} = 'failed')`.mapWith(
              Number
            ),
        })
        .from(generationItems)
        .where(eq(generationItems.batchId, batchId))
      const total = left?.total ?? 0
      if (total === 0) {
        await tx
          .update(generationBatches)
          .set({ deletedAt: new Date() })
          .where(eq(generationBatches.id, batchId))
        deletedBatchIds.push(batchId)
      } else {
        await tx
          .update(generationBatches)
          .set({
            count: total,
            doneCount: left!.done,
            failedCount: left!.failed,
          })
          .where(eq(generationBatches.id, batchId))
        // status too (e.g. partial -> done once the failed images are gone)
        await recomputeBatch(tx, batchId)
      }
    }
    await logActivity(tx, {
      actor: actorOf(actor),
      action: "item.delete",
      target: { type: "generation_batch", id: batchIds[0] ?? null },
      metadata: { itemIds: rows.map((r) => r.id), batchIds, deletedBatchIds },
    })
    return { deleted: rows.length, batchIds, deletedBatchIds }
  })
}

/** Failed item ids of a batch the actor manages (for "Thử lại N ảnh lỗi"). */
export async function failedItemIds(
  actor: LibraryViewer,
  batchId: string,
  tx: DbOrTx = db
): Promise<string[]> {
  await requireManagedBatch(actor, batchId, tx)
  const rows = await tx
    .select({ id: generationItems.id })
    .from(generationItems)
    .where(
      and(
        eq(generationItems.batchId, batchId),
        eq(generationItems.status, "failed")
      )
    )
    .orderBy(asc(generationItems.idx))
  return rows.map((r) => r.id)
}

// ---------------------------------------------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------------------------------------------

export interface OverviewStats {
  batchesToday: number
  imagesToday: number
  running: number
  /** admins only (null for staff) */
  activeAiAccounts: number | null
}

/** Start of "today" in APP_TIMEZONE, computed by Postgres. */
function startOfToday(): SQL {
  const tz = process.env.APP_TIMEZONE || "Asia/Ho_Chi_Minh"
  return sql`(date_trunc('day', now() at time zone ${tz}) at time zone ${tz})`
}

export async function overviewStats(
  viewer: LibraryViewer,
  tx: DbOrTx = db
): Promise<OverviewStats> {
  const visible = await visibilityNow(viewer, tx)
  const notDeleted = isNull(generationBatches.deletedAt)
  const [today] = await tx
    .select({ n: count() })
    .from(generationBatches)
    .where(
      and(notDeleted, visible, gte(generationBatches.createdAt, startOfToday()))
    )
  const [running] = await tx
    .select({ n: count() })
    .from(generationBatches)
    .where(
      and(
        notDeleted,
        visible,
        inArray(generationBatches.status, ["queued", "running"])
      )
    )
  const [images] = await tx
    .select({ n: count() })
    .from(generationItems)
    .innerJoin(
      generationBatches,
      eq(generationBatches.id, generationItems.batchId)
    )
    .where(
      and(
        notDeleted,
        visible,
        eq(generationItems.status, "done"),
        gte(generationItems.finishedAt, startOfToday())
      )
    )
  let activeAiAccounts: number | null = null
  if (viewer.role === "admin") {
    const [ai] = await tx
      .select({ n: count() })
      .from(aiAccounts)
      .where(and(eq(aiAccounts.enabled, true), eq(aiAccounts.status, "active")))
    activeAiAccounts = ai?.n ?? 0
  }
  return {
    batchesToday: today?.n ?? 0,
    imagesToday: images?.n ?? 0,
    running: running?.n ?? 0,
    activeAiAccounts,
  }
}
