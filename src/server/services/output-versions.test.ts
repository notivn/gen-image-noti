// Logo versions rendered from a real master PNG (fake render -> pipeline), current-version switching, access.
import { rmSync } from "node:fs"
import { randomUUID } from "node:crypto"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

vi.hoisted(() => {
  const tmp = process.env.TMPDIR || process.env.TEMP || "/tmp"
  process.env.MEDIA_DIR = `${tmp}/gen-image-ov-${Date.now()}-${Math.random().toString(36).slice(2)}`
})

import { db } from "@/server/db"
import {
  activityLog,
  assets,
  logoPresets,
  outputVersions,
} from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"
import { readAssetBuffer } from "@/server/storage/media-store"

import { getBatchDetail, getBatchStatus, getDownloadEntries } from "./library"
import {
  makeBatch,
  makeLogoPreset,
  makeUsers,
  removeUsers,
  type FixtureUser,
} from "./library-test-fixtures"
import {
  listLogoPresetOptions,
  presetPlacement,
  removeLogo,
  selectVersion,
} from "./output-versions"
import { chooseExif } from "@/server/image/pipeline"
import { PHONE_DEVICE_OPTIONS } from "@/server/image/exif/camera-profiles"

import { applyLogo, exifOptionsFor } from "./output-versions-render"

describe("presetPlacement", () => {
  it("maps a preset row to a pipeline placement (padding capped at 0.4)", () => {
    expect(
      presetPlacement({
        cellRow: 0,
        cellCol: 5,
        opacity: 0.5,
        scale: 0.8,
        padding: 0.5,
      })
    ).toEqual({
      row: 0,
      col: 5,
      opacity: 0.5,
      scale: 0.8,
      padding: 0.4,
    })
  })

  it("a free center (pos_x / pos_y) is passed through; numeric strings are accepted", () => {
    expect(
      presetPlacement({
        cellRow: 2,
        cellCol: 3,
        posX: "0.5" as unknown as number,
        posY: 0.4167,
        opacity: 1,
        scale: 0.8,
        padding: 0.1,
      })
    ).toMatchObject({ row: 2, col: 3, x: 0.5, y: 0.4167 })
  })
})

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 8)
let staff: FixtureUser
let other: FixtureUser
let admin: FixtureUser
let batchId = ""
let itemIds: string[] = []
let presetId = ""

describe.skipIf(!hasDb)("output versions (DB + pipeline)", () => {
  beforeAll(async () => {
    ;[staff, other, admin] = await makeUsers(tag, ["staff", "staff", "admin"])
    const b = await makeBatch(staff.id, [
      { status: "done" },
      { status: "done" },
      { status: "failed", errorMessage: "x" },
    ])
    batchId = b.batch.id
    itemIds = b.itemIds
    presetId = (await makeLogoPreset(admin.id, { cellRow: 0, cellCol: 0 })).id
  })

  afterAll(async () => {
    if (!hasDb) return
    await removeUsers([staff.id, other.id, admin.id])
    await db.delete(logoPresets).where(eq(logoPresets.id, presetId))
    rmSync(process.env.MEDIA_DIR!, { recursive: true, force: true })
  })

  it("lists presets with the logo size for the preview", async () => {
    const options = await listLogoPresetOptions()
    const mine = options.find((p) => p.id === presetId)
    expect(mine).toMatchObject({
      logoWidth: 80,
      logoHeight: 40,
      placement: { row: 0, col: 0 },
    })
  })

  it("apply: new JPG + thumb rendered from the master, becomes the current version; the plain file is kept", async () => {
    const before = await getBatchDetail(staff, batchId)
    const plainOut = before!.items[0]!.outputAssetId!
    const res = await applyLogo(staff, { itemIds: [itemIds[0]!], presetId })
    expect(res.applied).toBe(1)

    const [row] = await db
      .select()
      .from(outputVersions)
      .where(eq(outputVersions.id, res.versionIds[0]!))
    expect(row).toMatchObject({ itemId: itemIds[0], kind: "logo" })
    const cfg = row!.logoConfig as {
      presetId: string
      thumbAssetId: string
      placement: { row: number }
    }
    expect(cfg.presetId).toBe(presetId)
    expect(cfg.placement.row).toBe(0)
    const [jpg] = await db
      .select()
      .from(assets)
      .where(eq(assets.id, row!.outputAssetId))
    expect(jpg).toMatchObject({
      kind: "output",
      mime: "image/jpeg",
      width: 256,
      height: 256,
      ownerId: staff.id,
    })
    expect(jpg!.downloadName).toMatch(/^IMG_\d{8}_\d{6}\.jpg$/)
    const bytes = await readAssetBuffer(jpg!)
    expect(bytes!.subarray(0, 2).toString("hex")).toBe("ffd8")

    // the logo changed the top-left pixels compared with the plain export
    const plainBytes = await readAssetBuffer(plainOut)
    expect(Buffer.compare(bytes!, plainBytes!)).not.toBe(0)

    const status = await getBatchStatus(staff, batchId)
    expect(status!.items[0]!.outputAssetId).toBe(row!.outputAssetId)
    expect(status!.items[0]!.thumbAssetId).toBe(cfg.thumbAssetId)
    const detail = await getBatchDetail(staff, batchId)
    expect(detail!.items[0]).toMatchObject({
      hasLogo: true,
      currentVersion: row!.id,
    })
    expect(detail!.items[0]!.versions.map((v) => v.kind)).toEqual([
      "plain",
      "logo",
    ])
    // the zip now carries the logo version
    const zip = await getDownloadEntries(staff, batchId, [itemIds[0]!])
    expect(zip!.entries[0]!.assetId).toBe(row!.outputAssetId)

    const [log] = await db
      .select()
      .from(activityLog)
      .where(eq(activityLog.actorId, staff.id))
    expect(log?.action).toBe("output.logo.apply")
  })

  it("remove logo -> plain again; select the logo version back -> same file, no new render", async () => {
    const plainOut = (await getBatchDetail(staff, batchId))!.items[0]!
      .versions[0]!.outputAssetId
    expect(await removeLogo(staff, [itemIds[0]!, itemIds[1]!])).toEqual({
      removed: 1,
    })
    let detail = await getBatchDetail(staff, batchId)
    expect(detail!.items[0]).toMatchObject({
      hasLogo: false,
      currentVersion: "plain",
      outputAssetId: plainOut,
    })
    const logoVersion = detail!.items[0]!.versions[1]!
    await selectVersion(staff, itemIds[0]!, logoVersion.id)
    detail = await getBatchDetail(staff, batchId)
    expect(detail!.items[0]).toMatchObject({
      hasLogo: true,
      outputAssetId: logoVersion.outputAssetId,
      currentVersion: logoVersion.id,
    })
    expect(detail!.items[0]!.versions).toHaveLength(2)
    await selectVersion(staff, itemIds[0]!, "plain")
    expect((await getBatchDetail(staff, batchId))!.items[0]!.hasLogo).toBe(
      false
    )
  })

  it("admin override moves the logo; staff overrides are ignored", async () => {
    const res = await applyLogo(admin, {
      itemIds: [itemIds[1]!],
      presetId,
      override: { x: 0.5, y: 0.95, opacity: 0.5 },
    })
    const [row] = await db
      .select()
      .from(outputVersions)
      .where(eq(outputVersions.id, res.versionIds[0]!))
    expect(
      (row!.logoConfig as { placement: { row: number; opacity: number } })
        .placement
    ).toMatchObject({ row: 5, col: 3, x: 0.5, y: 0.95, opacity: 0.5 })
    const res2 = await applyLogo(staff, {
      itemIds: [itemIds[1]!],
      presetId,
      override: { x: 0.2, y: 0.5, opacity: 0.2 },
    })
    const [row2] = await db
      .select()
      .from(outputVersions)
      .where(eq(outputVersions.id, res2.versionIds[0]!))
    expect(
      (row2!.logoConfig as { placement: { row: number } }).placement.row
    ).toBe(0)
  })

  it("refuses unfinished items, other people's items and unknown presets", async () => {
    await expect(
      applyLogo(staff, { itemIds: [itemIds[2]!], presetId })
    ).rejects.toMatchObject({ code: "invalid_state" })
    await expect(
      applyLogo(other, { itemIds: [itemIds[0]!], presetId })
    ).rejects.toMatchObject({
      code: expect.stringMatching(/forbidden|not_found/),
    })
    await expect(
      applyLogo(staff, { itemIds: [itemIds[0]!], presetId: randomUUID() })
    ).rejects.toMatchObject({
      code: "preset_not_found",
    })
  })
})

describe.skipIf(!hasDb)("exifOptionsFor (re-render EXIF)", () => {
  const base = {
    batchId: "00000000-0000-4000-8000-0000000000aa",
    idx: 3,
    batchCreatedAt: new Date("2026-06-01T08:00:00Z"),
  }

  it("uses the phone and capture time stored on the item, whatever the current settings say", async () => {
    // a device the settings may not even allow any more, a time outside any exifDaysBack window
    const model = PHONE_DEVICE_OPTIONS.at(-1)!.id
    const takenAt = "2025-01-02T03:04:05.000Z"
    const { exif } = await exifOptionsFor({
      ...base,
      exif: { model, make: "x", takenAt },
    })
    expect(exif.devices).toEqual([model])
    expect(exif.takenAt?.toISOString()).toBe(takenAt)
    const chosen = chooseExif(exif)
    expect(chosen.profile.model).toBe(model)
    expect(chosen.takenAt.toISOString()).toBe(takenAt)
  })

  it("falls back to the current settings when the item has no stored EXIF", async () => {
    const { exif } = await exifOptionsFor({ ...base, exif: null })
    expect(exif.takenAt).toBeUndefined()
    expect(exif.seed).toBeTypeOf("number")
    expect(exif.sequence).toBe(3)
  })
})
