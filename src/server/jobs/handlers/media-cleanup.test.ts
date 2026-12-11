// media-cleanup job (DB + temp MEDIA_DIR): retention soft delete, purge of deleted batches after the grace period,
// shared inputs kept, deleted assets' files removed, orphan uploads soft-deleted, idempotent.
import { randomUUID } from "node:crypto"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { eq, inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { db } from "@/server/db"
import {
  appSettings,
  assets,
  characters,
  logoPresets,
  generationBatchProducts,
  generationBatches,
  generationItems,
  outputVersions,
  user,
} from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"

import {
  MEDIA_CLEANUP_GRACE_DAYS,
  purgeHiddenCharacters,
  runMediaCleanup,
  softDeleteOrphanUploads,
} from "./media-cleanup"

const mediaRoot = mkdtempSync(path.join(tmpdir(), "gen-media-cleanup-"))
process.env.MEDIA_DIR = mediaRoot

const hasDb = isTestDbReady()
const DAY = 24 * 60 * 60_000
const NOW = new Date("2026-12-09T03:40:00Z")
const ago = (days: number) => new Date(NOW.getTime() - days * DAY)

const userId = `u_mc_${randomUUID()}`
const createdAssets: string[] = []
const createdBatches: string[] = []
const createdPresets: string[] = []
const createdCharacters: string[] = []

/** asset row + a real file under MEDIA_DIR */
async function asset(
  opts: { deletedAt?: Date | null; kind?: string; createdAt?: Date } = {}
) {
  const storagePath = `2026/12/${randomUUID()}.jpg`
  const abs = path.join(mediaRoot, ...storagePath.split("/"))
  mkdirSync(path.dirname(abs), { recursive: true })
  writeFileSync(abs, "x")
  const [row] = await db
    .insert(assets)
    .values({
      kind: opts.kind ?? "output",
      storagePath,
      mime: "image/jpeg",
      bytes: 1,
      sha256: "a".repeat(64),
      ownerId: userId,
      deletedAt: opts.deletedAt ?? null,
      ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
    })
    .returning()
  createdAssets.push(row!.id)
  return { ...row!, abs }
}

async function batch(opts: {
  createdAt: Date
  deletedAt?: Date | null
  status?: string
  sourceAssetId?: string
}) {
  const [row] = await db
    .insert(generationBatches)
    .values({
      mode: "feedback",
      ownerId: userId,
      count: 1,
      status: opts.status ?? "done",
      doneCount: opts.status === "running" ? 0 : 1,
      createdAt: opts.createdAt,
      deletedAt: opts.deletedAt ?? null,
      sourceAssetId: opts.sourceAssetId ?? null,
    })
    .returning()
  createdBatches.push(row!.id)
  return row!
}

async function setRetention(days: number | null) {
  const value = {
    jpgQuality: 95,
    keepMaster: true,
    phoneDevices: null,
    exifDaysBack: 30,
    maxUploadEdge: 4096,
    watermarkRemoval: true,
    retentionDays: days,
  }
  await db
    .insert(appSettings)
    .values({ key: "image_processing", value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value } })
}

describe.skipIf(!hasDb)("media-cleanup (DB)", () => {
  beforeAll(async () => {
    await db.insert(user).values({
      id: userId,
      name: "mc",
      email: `${userId}@local.test`,
      role: "staff",
    })
  })
  afterAll(async () => {
    if (hasDb) {
      if (createdCharacters.length)
        await db
          .delete(characters)
          .where(inArray(characters.id, createdCharacters))
      if (createdPresets.length)
        await db
          .delete(logoPresets)
          .where(inArray(logoPresets.id, createdPresets))
      if (createdBatches.length)
        await db
          .delete(generationBatches)
          .where(inArray(generationBatches.id, createdBatches))
      if (createdAssets.length)
        await db.delete(assets).where(inArray(assets.id, createdAssets))
      await db.delete(user).where(eq(user.id, userId))
      await setRetention(null)
    }
    rmSync(mediaRoot, { recursive: true, force: true })
  })

  it("purges batches deleted before the grace period, keeps shared inputs and recent deletions", async () => {
    await setRetention(null)
    const shared = await asset()
    const out = await asset()
    const version = await asset()
    const old = await batch({
      createdAt: ago(40),
      deletedAt: ago(MEDIA_CLEANUP_GRACE_DAYS + 1),
      sourceAssetId: shared.id,
    })
    const [item] = await db
      .insert(generationItems)
      .values({
        batchId: old.id,
        idx: 0,
        status: "done",
        outputAssetId: out.id,
      })
      .returning()
    await db
      .insert(outputVersions)
      .values({ itemId: item!.id, kind: "logo", outputAssetId: version.id })
    const productPhoto = await asset()
    const productMask = await asset()
    await db.insert(generationBatchProducts).values({
      batchId: old.id,
      position: 1,
      assetId: productPhoto.id,
      maskAssetId: productMask.id,
    })
    // another live batch still uses the same source photo
    const live = await batch({ createdAt: ago(1), sourceAssetId: shared.id })
    const recentOut = await asset()
    const recent = await batch({ createdAt: ago(3), deletedAt: ago(1) })
    await db.insert(generationItems).values({
      batchId: recent.id,
      idx: 0,
      status: "done",
      outputAssetId: recentOut.id,
    })

    const r = await runMediaCleanup({ now: NOW })
    expect(r.batchesPurged).toBeGreaterThanOrEqual(1)
    expect(
      await db
        .select()
        .from(generationBatches)
        .where(eq(generationBatches.id, old.id))
    ).toHaveLength(0)
    expect(existsSync(out.abs)).toBe(false)
    expect(existsSync(version.abs)).toBe(false)
    // its product photos (generation_batch_products) went with it
    expect(existsSync(productPhoto.abs)).toBe(false)
    expect(existsSync(productMask.abs)).toBe(false)
    expect(
      await db.select().from(assets).where(eq(assets.id, out.id))
    ).toHaveLength(0)
    // shared input: still referenced by `live`
    expect(existsSync(shared.abs)).toBe(true)
    expect(
      await db.select().from(assets).where(eq(assets.id, shared.id))
    ).toHaveLength(1)
    // deleted only yesterday: untouched
    expect(existsSync(recentOut.abs)).toBe(true)
    expect(
      await db
        .select()
        .from(generationBatches)
        .where(eq(generationBatches.id, recent.id))
    ).toHaveLength(1)
    expect(live.deletedAt).toBeNull()

    // idempotent: a second run changes nothing more for these rows
    const again = await runMediaCleanup({ now: NOW })
    expect(again.fileErrors).toBe(0)
    expect(existsSync(shared.abs)).toBe(true)
  })

  it("removes files of assets soft-deleted past the grace period", async () => {
    const gone = await asset({ deletedAt: ago(MEDIA_CLEANUP_GRACE_DAYS + 2) })
    const fresh = await asset({ deletedAt: ago(1) })
    await runMediaCleanup({ now: NOW })
    expect(existsSync(gone.abs)).toBe(false)
    expect(
      await db.select().from(assets).where(eq(assets.id, gone.id))
    ).toHaveLength(0)
    expect(existsSync(fresh.abs)).toBe(true)
  })

  it("applies retentionDays to finished batches only", async () => {
    await setRetention(30)
    const oldDone = await batch({ createdAt: ago(31) })
    const oldRunning = await batch({ createdAt: ago(31), status: "running" })
    const young = await batch({ createdAt: ago(5) })
    const r = await runMediaCleanup({ now: NOW })
    expect(r.retentionSoftDeleted).toBeGreaterThanOrEqual(1)
    const rows = await db
      .select({
        id: generationBatches.id,
        deletedAt: generationBatches.deletedAt,
      })
      .from(generationBatches)
      .where(
        inArray(generationBatches.id, [oldDone.id, oldRunning.id, young.id])
      )
    const by = new Map(rows.map((x) => [x.id, x.deletedAt]))
    expect(by.get(oldDone.id)).not.toBeNull()
    expect(by.get(oldRunning.id)).toBeNull()
    expect(by.get(young.id)).toBeNull()
    await setRetention(null)
  })
  it("soft-deletes old unreferenced uploads only (orphans), idempotent", async () => {
    const old = ago(2)
    const orphanLogo = await asset({ kind: "logo", createdAt: old })
    const orphanSource = await asset({ kind: "source", createdAt: old })
    const presetLogo = await asset({ kind: "logo", createdAt: old })
    const versionLogo = await asset({ kind: "logo", createdAt: old })
    const batchProduct = await asset({ kind: "product", createdAt: old })
    // a second product of a "Ghép UGC" batch: referenced only from generation_batch_products
    const secondProduct = await asset({ kind: "product", createdAt: old })
    const secondMask = await asset({ kind: "mask", createdAt: old })
    const charPhoto = await asset({ kind: "character", createdAt: old })
    const freshUpload = await asset({
      kind: "source",
      createdAt: new Date(NOW.getTime() - 60 * 60_000),
    })
    const oldOutput = await asset({ kind: "output", createdAt: old })
    const versionOut = await asset({ kind: "output", createdAt: old })

    const [preset] = await db
      .insert(logoPresets)
      .values({ name: "mc", assetId: presetLogo.id })
      .returning()
    createdPresets.push(preset!.id)
    const [ch] = await db
      .insert(characters)
      .values({ name: "mc", assetId: charPhoto.id })
      .returning()
    createdCharacters.push(ch!.id)
    const b = await batch({ createdAt: old })
    await db
      .update(generationBatches)
      .set({ productAssetId: batchProduct.id })
      .where(eq(generationBatches.id, b.id))
    await db.insert(generationBatchProducts).values([
      { batchId: b.id, position: 0, assetId: batchProduct.id },
      {
        batchId: b.id,
        position: 1,
        assetId: secondProduct.id,
        maskAssetId: secondMask.id,
      },
    ])
    const [item] = await db
      .insert(generationItems)
      .values({ batchId: b.id, idx: 0, status: "done" })
      .returning()
    await db.insert(outputVersions).values({
      itemId: item!.id,
      kind: "logo",
      outputAssetId: versionOut.id,
      logoConfig: { logoAssetId: versionLogo.id, cellRow: 5, cellCol: 5 },
    })

    const ids = [
      orphanLogo,
      orphanSource,
      presetLogo,
      versionLogo,
      batchProduct,
      secondProduct,
      secondMask,
      charPhoto,
      freshUpload,
      oldOutput,
      versionOut,
    ].map((a) => a.id)
    const state = async () =>
      new Map(
        (
          await db
            .select({ id: assets.id, deletedAt: assets.deletedAt })
            .from(assets)
            .where(inArray(assets.id, ids))
        ).map((r) => [r.id, r.deletedAt?.toISOString() ?? null])
      )

    expect(await softDeleteOrphanUploads(NOW)).toBeGreaterThanOrEqual(2)
    const s1 = await state()
    expect(s1.get(orphanLogo.id)).toBe(NOW.toISOString())
    expect(s1.get(orphanSource.id)).toBe(NOW.toISOString())
    for (const kept of [
      presetLogo,
      versionLogo,
      batchProduct,
      secondProduct,
      secondMask,
      charPhoto,
      freshUpload,
      oldOutput,
      versionOut,
    ])
      expect(s1.get(kept.id)).toBeNull()
    // files stay until the grace period is over
    expect(existsSync(orphanLogo.abs)).toBe(true)

    // idempotent: a later run neither re-stamps nor widens the set
    const later = new Date(NOW.getTime() + 60_000)
    await softDeleteOrphanUploads(later)
    expect(await state()).toEqual(s1)
  })

  it("purges hidden characters past the grace period that no live batch uses; keeps the rest", async () => {
    const char = async (hidden: boolean, updatedAt: Date) => {
      const a = await asset({ kind: "character", createdAt: updatedAt })
      const [row] = await db
        .insert(characters)
        .values({
          name: "mc",
          assetId: a.id,
          createdBy: userId,
          hidden,
          createdAt: updatedAt,
          updatedAt,
        })
        .returning()
      createdCharacters.push(row!.id)
      return { ...row!, asset: a }
    }
    const useIn = async (characterId: string, deletedAt: Date | null) => {
      const b = await batch({ createdAt: ago(20), deletedAt })
      await db
        .update(generationBatches)
        .set({ characterId })
        .where(eq(generationBatches.id, b.id))
      return b
    }
    const gone = await char(true, ago(10))
    const deletedBatch = await useIn(gone.id, ago(2))
    const usedLive = await char(true, ago(10))
    await useIn(usedLive.id, null)
    const recent = await char(true, ago(1))
    const visible = await char(false, ago(10))

    expect(
      await purgeHiddenCharacters(ago(MEDIA_CLEANUP_GRACE_DAYS), NOW)
    ).toBeGreaterThanOrEqual(1)
    const left = (
      await db
        .select({ id: characters.id })
        .from(characters)
        .where(
          inArray(characters.id, [gone.id, usedLive.id, recent.id, visible.id])
        )
    ).map((r) => r.id)
    expect(left.sort()).toEqual([usedLive.id, recent.id, visible.id].sort())
    // the FK of the soft-deleted batch is cleared, its photo soft-deleted (file goes after the grace period)
    const [b] = await db
      .select({ characterId: generationBatches.characterId })
      .from(generationBatches)
      .where(eq(generationBatches.id, deletedBatch.id))
    expect(b!.characterId).toBeNull()
    const [a] = await db
      .select({ deletedAt: assets.deletedAt })
      .from(assets)
      .where(eq(assets.id, gone.asset.id))
    expect(a!.deletedAt).not.toBeNull()
    const [kept] = await db
      .select({ deletedAt: assets.deletedAt })
      .from(assets)
      .where(eq(assets.id, usedLive.asset.id))
    expect(kept!.deletedAt).toBeNull()
  })
})
