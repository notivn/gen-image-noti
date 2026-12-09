// storeUpload (DB + temp MEDIA_DIR): sanitized photo, masks resized to their photo, rejected inputs.
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { studio } from "@/lib/i18n/vi/studio"
import { isTestDbReady } from "@/server/db/test-utils"
import { rgbaToPng, solidJpeg } from "@/server/image/test-utils"
import { getAsset } from "@/server/storage/media-store"

import type { BatchActor } from "./batch-service"
import { generationFixtures } from "./test-helpers"
import { isUploadKind, storeUpload, UploadRejected } from "./uploads"

describe("isUploadKind", () => {
  it("accepts only the studio kinds", () => {
    expect(isUploadKind("mask")).toBe(true)
    expect(isUploadKind("output")).toBe(false)
    expect(isUploadKind(null)).toBe(false)
  })
})

const hasDb = isTestDbReady()
const fx = generationFixtures("up")

describe.skipIf(!hasDb)("storeUpload (DB)", () => {
  let staff: BatchActor
  let other: BatchActor
  beforeAll(async () => {
    await fx.setup()
    staff = await fx.user("staff")
    other = await fx.user("staff")
  })
  afterAll(async () => {
    if (hasDb) await fx.cleanup()
  })

  it("stores a sanitized photo owned by the uploader", async () => {
    const out = await storeUpload(
      { buffer: await solidJpeg(300, 200), kind: "product" },
      staff
    )
    expect(out).toMatchObject({
      width: 300,
      height: 200,
      thumbUrl: `/api/media/${out.assetId}`,
    })
    expect(await getAsset(out.assetId)).toMatchObject({
      kind: "product",
      ownerId: staff.id,
      mime: "image/jpeg",
    })
  })

  it("mask: resized to the photo it was painted on; foreign photo refused", async () => {
    const photo = await storeUpload(
      { buffer: await solidJpeg(320, 240), kind: "source" },
      staff
    )
    const raw = Buffer.alloc(160 * 120 * 4, 255)
    const mask = await storeUpload(
      {
        buffer: await rgbaToPng(raw, 160, 120),
        kind: "mask",
        forAssetId: photo.assetId,
      },
      staff
    )
    expect(mask).toMatchObject({ width: 320, height: 240 })
    expect(await getAsset(mask.assetId)).toMatchObject({
      kind: "mask",
      mime: "image/png",
      width: 320,
    })
    await expect(
      storeUpload(
        {
          buffer: await rgbaToPng(raw, 160, 120),
          kind: "mask",
          forAssetId: photo.assetId,
        },
        other
      )
    ).rejects.toMatchObject({ code: "bad_mask" })
  })

  it("garbage bytes: unsupported format with a Vietnamese message", async () => {
    const err = await storeUpload(
      { buffer: Buffer.from("not an image"), kind: "source" },
      staff
    ).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(UploadRejected)
    expect(err).toMatchObject({
      code: "unsupported_format",
      status: 415,
      message: studio.upload.errors.unsupported_format,
    })
  })
})
