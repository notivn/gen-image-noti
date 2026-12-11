// Job "media-cleanup" (daily, idempotent): frees disk space taken by images nobody can open any more.
//   0. Orphan uploads (source / product / mask / character / background / logo) older than 24 h that nothing references are
//      soft-deleted (their files go with step 3 after the grace period).
//   1. Retention (image_processing.retentionDays, null = keep forever, product.md §4.9): finished batches created
//      more than N days ago are soft-deleted (like "Xoá" in the library).
//   2. Batches soft-deleted more than GRACE_DAYS ago are removed for good: the batch row (items and output versions
//      cascade) and every asset it used that nothing else references; then their files.
//   3. Hidden characters (one-off people of a compose batch, or deleted-but-used ones) last changed more than
//      GRACE_DAYS ago that no live batch uses any more: the row goes (generation_batches.character_id of soft-deleted
//      batches is ON DELETE SET NULL) and its photo is soft-deleted (file removed by step 4 after the grace period).
//      Same for hidden backgrounds (generation_batches.background_id).
//   4. Assets soft-deleted more than GRACE_DAYS ago (deleted characters, logos, single images...): the file is
//      removed; the row too when no other row references it (a referenced row stays, its file is gone).
// Files are removed AFTER the transaction that deleted their rows committed (a crash leaves at worst an orphan file,
// never a row pointing at a missing file of a live asset). Framework-free (bundled into dist/worker.mjs).
import { and, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm"

import { logActivity, SYSTEM_ACTOR } from "@/server/audit/activity"
import { db, type DbOrTx } from "@/server/db"
import {
  assets,
  backgroundImages,
  backgrounds,
  characterImages,
  characters,
  generationBatchProducts,
  generationBatches,
  generationItems,
  outputVersions,
} from "@/server/db/schema"
import { getSetting } from "@/server/settings/app-settings"
import { removeAssetFile } from "@/server/storage/media-store"

import { JOB_NAMES } from "../names"
import type { JobDefinition } from "../types"

/** soft-deleted things stay recoverable on disk this long before their files go */
export const MEDIA_CLEANUP_GRACE_DAYS = 7
/** at most this many batches / assets per run (the next daily run continues) */
const MAX_BATCHES_PER_RUN = 200
const MAX_ASSETS_PER_RUN = 2000
const DAY_MS = 24 * 60 * 60_000
const TERMINAL_BATCH_STATUSES = ["done", "partial", "failed", "cancelled"]

export interface MediaCleanupResult {
  orphanUploadsSoftDeleted: number
  retentionSoftDeleted: number
  batchesPurged: number
  hiddenCharactersPurged: number
  hiddenBackgroundsPurged: number
  assetsPurged: number
  filesRemoved: number
  fileErrors: number
}

function isFkViolation(e: unknown): boolean {
  for (let cur: unknown = e, i = 0; cur && i < 5; i++) {
    if ((cur as { code?: unknown }).code === "23503") return true
    cur = (cur as { cause?: unknown }).cause
  }
  return false
}

/** Delete one asset row inside a savepoint; false when another row still references it (FK violation). */
async function tryDeleteAssetRow(tx: DbOrTx, id: string): Promise<boolean> {
  try {
    await (tx as typeof db).transaction(async (sp) => {
      await sp.delete(assets).where(eq(assets.id, id))
    })
    return true
  } catch (e) {
    if (isFkViolation(e)) return false
    throw e
  }
}

/** upload kinds that may become orphans (never output / master / thumb / raw / preview) */
export const ORPHAN_UPLOAD_KINDS = [
  "source",
  "product",
  "mask",
  "character",
  "background",
  "logo",
] as const
/** an upload nothing references is soft-deleted after this long (the studio may still be about to use it) */
export const ORPHAN_UPLOAD_HOURS = 24

/**
 * Step 0: soft-delete uploads (source / product / mask / character / background / logo) older than ORPHAN_UPLOAD_HOURS
 * that no row references: no batch input (source / product / product_mask, generation_batch_products), no character or background (cover or
 * photo), no logo preset, no
 * output_versions.logo_config->>'logoAssetId', no generation item, no prompt preview. Step 3 later removes their files
 * after the grace period, so a mistake stays recoverable for MEDIA_CLEANUP_GRACE_DAYS. Idempotent.
 */
export async function softDeleteOrphanUploads(now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - ORPHAN_UPLOAD_HOURS * 60 * 60_000)
  const kinds = sql.join(
    ORPHAN_UPLOAD_KINDS.map((k) => sql`${k}`),
    sql`, `
  )
  const res = await db.execute(sql`
    update assets a set deleted_at = ${now}
    where a.id in (
      select a2.id from assets a2
      where a2.deleted_at is null
        and a2.kind in (${kinds})
        and a2.created_at < ${cutoff}
        and not exists (select 1 from generation_batches b
          where b.source_asset_id = a2.id or b.product_asset_id = a2.id or b.product_mask_asset_id = a2.id)
        and not exists (select 1 from generation_batch_products bp
          where bp.asset_id = a2.id or bp.mask_asset_id = a2.id)
        and not exists (select 1 from characters c where c.asset_id = a2.id)
        and not exists (select 1 from character_images ci where ci.asset_id = a2.id)
        and not exists (select 1 from backgrounds g where g.asset_id = a2.id)
        and not exists (select 1 from background_images gi where gi.asset_id = a2.id)
        and not exists (select 1 from logo_presets l where l.asset_id = a2.id)
        and not exists (select 1 from output_versions v
          where v.output_asset_id = a2.id or v.logo_config->>'logoAssetId' = a2.id::text)
        and not exists (select 1 from generation_items i
          where i.raw_asset_id = a2.id or i.master_asset_id = a2.id
             or i.output_asset_id = a2.id or i.thumb_asset_id = a2.id)
        and not exists (select 1 from prompt_templates p where p.preview_asset_id = a2.id)
      limit ${MAX_ASSETS_PER_RUN}
    )`)
  return res.rowCount ?? 0
}

/** Step 1: soft-delete finished batches older than retentionDays. Returns how many. */
export async function applyRetention(
  now: Date,
  retentionDays: number | null
): Promise<number> {
  if (!retentionDays) return 0
  const cutoff = new Date(now.getTime() - retentionDays * DAY_MS)
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(generationBatches)
      .set({ deletedAt: now })
      .where(
        and(
          isNull(generationBatches.deletedAt),
          lt(generationBatches.createdAt, cutoff),
          inArray(generationBatches.status, TERMINAL_BATCH_STATUSES)
        )
      )
      .returning({ id: generationBatches.id })
    if (rows.length)
      await logActivity(tx, {
        actor: SYSTEM_ACTOR,
        action: "batch.delete",
        target: { type: "batch", id: null, label: `${rows.length}` },
        metadata: { reason: "retention", retentionDays, count: rows.length },
      })
    return rows.length
  })
}

/** Step 2: purge batches soft-deleted before `cutoff`. Returns batches purged + storage paths to remove. */
export async function purgeDeletedBatches(
  cutoff: Date
): Promise<{ batches: number; assets: number; paths: string[] }> {
  const batches = await db
    .select({
      id: generationBatches.id,
      source: generationBatches.sourceAssetId,
      product: generationBatches.productAssetId,
      mask: generationBatches.productMaskAssetId,
    })
    .from(generationBatches)
    .where(
      and(
        isNotNull(generationBatches.deletedAt),
        lt(generationBatches.deletedAt, cutoff)
      )
    )
    .limit(MAX_BATCHES_PER_RUN)
  let purgedAssets = 0
  const paths: string[] = []
  for (const b of batches) {
    await db.transaction(async (tx) => {
      const items = await tx
        .select({
          id: generationItems.id,
          raw: generationItems.rawAssetId,
          master: generationItems.masterAssetId,
          output: generationItems.outputAssetId,
          thumb: generationItems.thumbAssetId,
        })
        .from(generationItems)
        .where(eq(generationItems.batchId, b.id))
      const itemIds = items.map((i) => i.id)
      const versions = itemIds.length
        ? await tx
            .select({ asset: outputVersions.outputAssetId })
            .from(outputVersions)
            .where(inArray(outputVersions.itemId, itemIds))
        : []
      const products = await tx
        .select({
          asset: generationBatchProducts.assetId,
          mask: generationBatchProducts.maskAssetId,
        })
        .from(generationBatchProducts)
        .where(eq(generationBatchProducts.batchId, b.id))
      const ids = new Set<string>()
      for (const v of [b.source, b.product, b.mask]) if (v) ids.add(v)
      for (const p of products)
        for (const v of [p.asset, p.mask]) if (v) ids.add(v)
      for (const i of items)
        for (const v of [i.raw, i.master, i.output, i.thumb]) if (v) ids.add(v)
      for (const v of versions) if (v.asset) ids.add(v.asset)
      // batch row first: items, output versions and product rows cascade, so the assets lose those references
      await tx.delete(generationBatches).where(eq(generationBatches.id, b.id))
      if (!ids.size) return
      const rows = await tx
        .select({ id: assets.id, storagePath: assets.storagePath })
        .from(assets)
        .where(inArray(assets.id, [...ids]))
      for (const a of rows) {
        // an input shared with another batch / a character keeps its row and file
        if (await tryDeleteAssetRow(tx, a.id)) {
          purgedAssets++
          paths.push(a.storagePath)
        }
      }
    })
  }
  return { batches: batches.length, assets: purgedAssets, paths }
}

/**
 * Step 3: hidden characters (not in the Kho) unchanged since before `cutoff` and used by no live batch: row deleted,
 * photo soft-deleted (`now`) unless another character still uses the same asset. Returns how many rows went.
 */
export async function purgeHiddenCharacters(
  cutoff: Date,
  now: Date
): Promise<number> {
  return db.transaction(async (tx) => {
    // the sample photos go with the row (character_images cascades): collect them first
    const doomed = sql`${characters.id} in (select c2.id from characters c2
            where c2.hidden and c2.updated_at < ${cutoff}
              and not exists (select 1 from generation_batches b
                where b.character_id = c2.id and b.deleted_at is null)
            limit ${MAX_ASSETS_PER_RUN})`
    const ids = (
      await tx.select({ id: characters.id }).from(characters).where(doomed)
    ).map((r) => r.id)
    if (!ids.length) return 0
    const photos = await tx
      .select({ assetId: characterImages.assetId })
      .from(characterImages)
      .where(inArray(characterImages.characterId, ids))
    const gone = await tx
      .delete(characters)
      .where(inArray(characters.id, ids))
      .returning({ assetId: characters.assetId })
    const assetIds = [
      ...new Set([
        ...gone.map((g) => g.assetId),
        ...photos.map((p) => p.assetId),
      ]),
    ]
    if (assetIds.length)
      await tx.execute(sql`
        update assets a set deleted_at = ${now}
        where a.id in (${sql.join(
          assetIds.map((id) => sql`${id}::uuid`),
          sql`, `
        )})
          and a.deleted_at is null
          and not exists (select 1 from characters c where c.asset_id = a.id)
          and not exists (select 1 from character_images ci where ci.asset_id = a.id)`)
    return gone.length
  })
}

/**
 * Step 3b: hidden backgrounds (not in the Kho) unchanged since before `cutoff` and used by no live batch: row deleted,
 * photo soft-deleted (`now`) unless another background still uses the same asset. Returns how many rows went.
 */
export async function purgeHiddenBackgrounds(
  cutoff: Date,
  now: Date
): Promise<number> {
  return db.transaction(async (tx) => {
    // the sample photos go with the row (background_images cascades): collect them first
    const doomed = sql`${backgrounds.id} in (select c2.id from backgrounds c2
            where c2.hidden and c2.updated_at < ${cutoff}
              and not exists (select 1 from generation_batches b
                where b.background_id = c2.id and b.deleted_at is null)
            limit ${MAX_ASSETS_PER_RUN})`
    const ids = (
      await tx.select({ id: backgrounds.id }).from(backgrounds).where(doomed)
    ).map((r) => r.id)
    if (!ids.length) return 0
    const photos = await tx
      .select({ assetId: backgroundImages.assetId })
      .from(backgroundImages)
      .where(inArray(backgroundImages.backgroundId, ids))
    const gone = await tx
      .delete(backgrounds)
      .where(inArray(backgrounds.id, ids))
      .returning({ assetId: backgrounds.assetId })
    const assetIds = [
      ...new Set([
        ...gone.map((g) => g.assetId),
        ...photos.map((p) => p.assetId),
      ]),
    ]
    if (assetIds.length)
      await tx.execute(sql`
        update assets a set deleted_at = ${now}
        where a.id in (${sql.join(
          assetIds.map((id) => sql`${id}::uuid`),
          sql`, `
        )})
          and a.deleted_at is null
          and not exists (select 1 from backgrounds c where c.asset_id = a.id)
          and not exists (select 1 from background_images ci where ci.asset_id = a.id)`)
    return gone.length
  })
}

/** Step 4: soft-deleted assets past the grace period: rows (when unreferenced) + files. */
export async function purgeDeletedAssets(
  cutoff: Date
): Promise<{ assets: number; paths: string[] }> {
  const rows = await db
    .select({ id: assets.id, storagePath: assets.storagePath })
    .from(assets)
    .where(and(isNotNull(assets.deletedAt), lt(assets.deletedAt, cutoff)))
    .orderBy(assets.deletedAt)
    .limit(MAX_ASSETS_PER_RUN)
  let deleted = 0
  const paths: string[] = []
  for (const a of rows) {
    if (await tryDeleteAssetRow(db, a.id)) deleted++
    // referenced rows stay (soft-deleted = never served), but their file is no longer needed either
    paths.push(a.storagePath)
  }
  return { assets: deleted, paths }
}

export async function runMediaCleanup(
  opts: { now?: Date; signal?: AbortSignal; log?: (msg: string) => void } = {}
): Promise<MediaCleanupResult> {
  const now = opts.now ?? new Date()
  const { retentionDays } = await getSetting("image_processing")
  const orphanUploadsSoftDeleted = await softDeleteOrphanUploads(now)
  const retentionSoftDeleted = await applyRetention(now, retentionDays)
  const cutoff = new Date(now.getTime() - MEDIA_CLEANUP_GRACE_DAYS * DAY_MS)
  const fromBatches = await purgeDeletedBatches(cutoff)
  const hiddenCharactersPurged = await purgeHiddenCharacters(cutoff, now)
  const hiddenBackgroundsPurged = await purgeHiddenBackgrounds(cutoff, now)
  const fromAssets = opts.signal?.aborted
    ? { assets: 0, paths: [] }
    : await purgeDeletedAssets(cutoff)
  let filesRemoved = 0
  let fileErrors = 0
  for (const storagePath of [...fromBatches.paths, ...fromAssets.paths]) {
    try {
      await removeAssetFile({ storagePath })
      filesRemoved++
    } catch {
      // missing / unsafe path: logged as a count only (no paths in logs)
      fileErrors++
    }
  }
  if (fileErrors) opts.log?.(`${fileErrors} file(s) could not be removed`)
  return {
    orphanUploadsSoftDeleted,
    retentionSoftDeleted,
    batchesPurged: fromBatches.batches,
    hiddenCharactersPurged,
    hiddenBackgroundsPurged,
    assetsPurged: fromBatches.assets + fromAssets.assets,
    filesRemoved,
    fileErrors,
  }
}

export const mediaCleanupJob: JobDefinition = {
  name: JOB_NAMES.mediaCleanup,
  cron: "40 3 * * *",
  queue: { expireInSeconds: 30 * 60, retryLimit: 1 },
  useJobSignal: true,
  handler: async (_data, ctx) =>
    runMediaCleanup({ signal: ctx.signal, log: ctx.log }),
}
