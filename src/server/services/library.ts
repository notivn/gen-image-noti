// Library read models (Thư viện + Tổng quan). Framework-free; every read applies the visibility rule:
// admins see every batch, staff see their own, plus everyone's when the setting team_can_view is on.
// Mutations (create batch, retry, delete...) belong to the studio/library feature services.
import { and, asc, count, desc, eq, gte, inArray, isNull, sql, type SQL } from "drizzle-orm"

import { db, type DbOrTx } from "@/server/db"
import {
  aiAccounts,
  generationBatches,
  generationItems,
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
import { getSetting } from "@/server/settings/app-settings"

export interface LibraryViewer {
  id: string
  role: "admin" | "staff"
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
  /** thumb asset ids of the first (up to 4) finished images, by item order */
  thumbAssetIds: string[]
}

export interface BatchItemView {
  id: string
  idx: number
  status: ItemStatus
  provider: string | null
  errorMessage: string | null
  thumbAssetId: string | null
  outputAssetId: string | null
}

export interface BatchDetail extends BatchCard {
  aspect: AspectRatio
  providerPref: ProviderPref
  userNote: string | null
  sceneText: string | null
  items: BatchItemView[]
}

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
}

function toCard(r: CardRow, thumbs: string[]): BatchCard {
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
    thumbAssetIds: thumbs,
  }
}

async function firstThumbs(
  batchIds: string[],
  tx: DbOrTx
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>()
  if (batchIds.length === 0) return out
  const rows = await tx
    .select({
      batchId: generationItems.batchId,
      thumb: generationItems.thumbAssetId,
    })
    .from(generationItems)
    .where(
      and(
        inArray(generationItems.batchId, batchIds),
        eq(generationItems.status, "done"),
        sql`${generationItems.thumbAssetId} is not null`
      )
    )
    .orderBy(asc(generationItems.batchId), asc(generationItems.idx))
  for (const r of rows) {
    const list = out.get(r.batchId) ?? []
    if (list.length < 4 && r.thumb) list.push(r.thumb)
    out.set(r.batchId, list)
  }
  return out
}

/** Newest batches first (soft-deleted ones excluded). */
export async function listBatches(
  viewer: LibraryViewer,
  opts: { limit?: number } = {},
  tx: DbOrTx = db
): Promise<BatchCard[]> {
  const limit = Math.max(1, Math.min(opts.limit ?? 30, 100))
  const rows = await tx
    .select(cardColumns)
    .from(generationBatches)
    .leftJoin(user, eq(user.id, generationBatches.ownerId))
    .leftJoin(
      promptTemplates,
      eq(promptTemplates.id, generationBatches.templateId)
    )
    .where(
      and(
        isNull(generationBatches.deletedAt),
        await visibilityNow(viewer, tx)
      )
    )
    .orderBy(desc(generationBatches.createdAt))
    .limit(limit)
  const thumbs = await firstThumbs(
    rows.map((r) => r.id),
    tx
  )
  return rows.map((r) => toCard(r, thumbs.get(r.id) ?? []))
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
      userNote: generationBatches.userNote,
      sceneText: generationBatches.sceneText,
    })
    .from(generationBatches)
    .leftJoin(user, eq(user.id, generationBatches.ownerId))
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
  if (!row) return null
  const items = await tx
    .select({
      id: generationItems.id,
      idx: generationItems.idx,
      status: generationItems.status,
      provider: generationItems.provider,
      errorMessage: generationItems.errorMessage,
      thumbAssetId: generationItems.thumbAssetId,
      outputAssetId: generationItems.outputAssetId,
    })
    .from(generationItems)
    .where(eq(generationItems.batchId, batchId))
    .orderBy(asc(generationItems.idx))
  const thumbs = items
    .filter((i) => i.status === "done" && i.thumbAssetId)
    .slice(0, 4)
    .map((i) => i.thumbAssetId!)
  return {
    ...toCard(row, thumbs),
    aspect: row.aspect as AspectRatio,
    providerPref: row.providerPref as ProviderPref,
    userNote: row.userNote,
    sceneText: row.sceneText,
    items: items.map((i) => ({ ...i, status: i.status as ItemStatus })),
  }
}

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
