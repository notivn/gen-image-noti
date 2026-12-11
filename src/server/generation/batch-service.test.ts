// createBatch + retryItems / cancelBatch (DB): validation of references, items + variations, jobs, counters.
import { asc, eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { createBatchSchema } from "@/lib/schemas/generation"
import { db } from "@/server/db"
import {
  activityLog,
  backgrounds,
  characters,
  generationBatchProducts,
  generationBatches,
  generationItems,
} from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"
import { createRng } from "@/server/image/rng"

import { cancelBatch, retryItems } from "./batch-control"
import { getBatchProducts } from "./batch-products"
import {
  createBatch,
  GenerationInputError,
  type BatchActor,
} from "./batch-service"
import { deriveBatchStatus } from "./batch-state"
import { exifSeedFor } from "./enqueue"
import { generationFixtures } from "./test-helpers"

describe("deriveBatchStatus", () => {
  const c = (o: Partial<Parameters<typeof deriveBatchStatus>[0]>) => ({
    total: 4,
    done: 0,
    failed: 0,
    cancelled: 0,
    active: 0,
    started: 0,
    ...o,
  })
  it("queued until an item starts, running while any is active", () => {
    expect(deriveBatchStatus(c({ active: 4 }))).toBe("queued")
    expect(deriveBatchStatus(c({ active: 3, started: 1 }))).toBe("running")
  })
  it("terminal states", () => {
    expect(deriveBatchStatus(c({ done: 4, started: 4 }))).toBe("done")
    expect(deriveBatchStatus(c({ done: 3, failed: 1, started: 4 }))).toBe(
      "partial"
    )
    expect(deriveBatchStatus(c({ failed: 4, started: 4 }))).toBe("failed")
    expect(deriveBatchStatus(c({ done: 1, cancelled: 3, started: 1 }))).toBe(
      "cancelled"
    )
  })
})

describe("exifSeedFor", () => {
  it("is stable per batch and differs between batches", () => {
    expect(exifSeedFor("a")).toBe(exifSeedFor("a"))
    expect(exifSeedFor("a")).not.toBe(exifSeedFor("b"))
  })
})

const hasDb = isTestDbReady()
const fx = generationFixtures("bs")

describe.skipIf(!hasDb)("createBatch / retry / cancel (DB)", () => {
  let staff: BatchActor
  let other: BatchActor
  let admin: BatchActor

  beforeAll(async () => {
    await fx.setup()
    staff = await fx.user("staff")
    other = await fx.user("staff")
    admin = await fx.user("admin")
  })
  afterAll(async () => {
    if (hasDb) await fx.cleanup()
  })

  const feedback = async (over: Record<string, unknown> = {}) => {
    const tpl = await fx.template("feedback", ["v1", "v2", "v3", "v4", "v5"])
    const src = await fx.photo(staff.id)
    return createBatchSchema.parse({
      mode: "feedback",
      templateId: tpl.id,
      count: 4,
      aspect: "4:5",
      providerPref: "auto",
      sourceAssetId: src.id,
      note: "nữ 25 tuổi",
      ...over,
    })
  }

  it("feedback: batch + N items with distinct variations + N jobs + activity log", async () => {
    fx.sent.length = 0
    const input = await feedback()
    const res = await createBatch(input, staff, { rng: createRng(1) })
    expect(res.enqueueFailed).toBe(false)
    expect(res.itemIds).toHaveLength(4)
    const [batch] = await db
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.id, res.batchId))
    expect(batch).toMatchObject({
      mode: "feedback",
      ownerId: staff.id,
      count: 4,
      aspect: "4:5",
      status: "queued",
      userNote: "nữ 25 tuổi",
      sceneText: null,
      sourceAssetId: input.sourceAssetId,
      productAssetId: null,
    })
    const items = await db
      .select()
      .from(generationItems)
      .where(eq(generationItems.batchId, res.batchId))
      .orderBy(asc(generationItems.idx))
    expect(items.map((i) => i.idx)).toEqual([0, 1, 2, 3])
    expect(new Set(items.map((i) => i.variation)).size).toBe(4)
    expect(items.every((i) => i.status === "queued")).toBe(true)
    expect(fx.sent.map((s) => s.data.itemId)).toEqual(res.itemIds)
    expect(fx.sent.every((s) => s.name === "generate-item")).toBe(true)
    const logs = await db
      .select()
      .from(activityLog)
      .where(eq(activityLog.targetId, res.batchId))
    expect(logs.map((l) => l.action)).toContain("batch.create")
  })

  it("rejects another user's upload, a missing template and a wrong-mode template", async () => {
    const foreign = await fx.photo(other.id)
    await expect(
      createBatch(await feedback({ sourceAssetId: foreign.id }), staff)
    ).rejects.toBeInstanceOf(GenerationInputError)
    // admins may reuse any upload
    await expect(
      createBatch(
        await feedback({ sourceAssetId: foreign.id, count: 1 }),
        admin
      )
    ).resolves.toMatchObject({ enqueueFailed: false })
    const compose = await fx.template("compose", [])
    await expect(
      createBatch(await feedback({ templateId: compose.id }), staff)
    ).rejects.toThrow(/chế độ khác/)
    const inactive = await fx.template("feedback", [], { active: false })
    await expect(
      createBatch(await feedback({ templateId: inactive.id }), staff)
    ).rejects.toBeInstanceOf(GenerationInputError)
  })

  it("rejects a mask whose size differs from the photo", async () => {
    const mask = await fx.mask(staff.id, 100, 100)
    await expect(
      createBatch(await feedback({ maskAssetId: mask.id }), staff)
    ).rejects.toMatchObject({ field: "maskAssetId" })
  })

  it("compose with a one-off character: hidden character row unless saved to the Kho", async () => {
    const product = await fx.photo(staff.id, "product")
    const mask = await fx.mask(staff.id)
    const person = await fx.photo(staff.id, "character", 400, 400)
    const input = createBatchSchema.parse({
      mode: "compose",
      count: 2,
      aspect: "1:1",
      providerPref: "gemini",
      productAssetId: product.id,
      maskAssetId: mask.id,
      characterAssetId: person.id,
      scene: "đang cầm trên tay",
    })
    const res = await createBatch(input, staff)
    const [batch] = await db
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.id, res.batchId))
    expect(batch).toMatchObject({
      mode: "compose",
      productAssetId: product.id,
      productMaskAssetId: mask.id,
      sceneText: "đang cầm trên tay",
      templateId: null,
    })
    const [ch] = await db
      .select()
      .from(characters)
      .where(eq(characters.id, batch!.characterId!))
    expect(ch).toMatchObject({
      hidden: true,
      assetId: person.id,
      createdBy: staff.id,
    })
  })

  it("compose with several products: rows in order, first one also on the batch; a painted area each", async () => {
    const shirt = await fx.photo(staff.id, "product", 500, 600)
    const shirtMask = await fx.mask(staff.id, 500, 600)
    const shoes = await fx.photo(staff.id, "product", 300, 200)
    const shoesMask = await fx.mask(staff.id, 300, 200)
    const person = await fx.photo(staff.id, "character", 400, 400)
    const input = (products: unknown[]) =>
      createBatchSchema.parse({
        mode: "compose",
        count: 1,
        aspect: "4:5",
        providerPref: "auto",
        products,
        characterAssetId: person.id,
        scene: "dạo phố",
      })
    const res = await createBatch(
      input([
        { assetId: shirt.id, maskAssetId: shirtMask.id, label: " áo sơ mi " },
        { assetId: shoes.id, maskAssetId: shoesMask.id },
      ]),
      staff
    )
    const [batch] = await db
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.id, res.batchId))
    expect(batch).toMatchObject({
      productAssetId: shirt.id,
      productMaskAssetId: shirtMask.id,
    })
    expect(await getBatchProducts(res.batchId)).toEqual([
      {
        position: 0,
        assetId: shirt.id,
        maskAssetId: shirtMask.id,
        label: "áo sơ mi",
      },
      {
        position: 1,
        assetId: shoes.id,
        maskAssetId: shoesMask.id,
        label: null,
      },
    ])

    // 2+ products: an unpainted one is refused (schema and service)
    const unpainted = [
      { assetId: shirt.id, maskAssetId: shirtMask.id },
      { assetId: shoes.id },
    ]
    expect(
      createBatchSchema.safeParse({
        mode: "compose",
        count: 1,
        aspect: "1:1",
        providerPref: "auto",
        products: unpainted,
        characterAssetId: person.id,
        scene: "x",
      }).success
    ).toBe(false)
    await expect(
      createBatch(
        {
          ...input([unpainted[0]]),
          products: unpainted.map((p) => ({
            maskAssetId: null,
            label: "",
            ...p,
          })),
        },
        staff
      )
    ).rejects.toMatchObject({ field: "products" })
    // a painted area of another photo's size
    await expect(
      createBatch(
        input([
          { assetId: shirt.id, maskAssetId: shoesMask.id },
          { assetId: shoes.id, maskAssetId: shoesMask.id },
        ]),
        staff
      )
    ).rejects.toMatchObject({ field: "products" })
    // someone else's photo
    const theirs = await fx.photo(admin.id, "product", 300, 200)
    await expect(
      createBatch(
        input([
          { assetId: shirt.id, maskAssetId: shirtMask.id },
          { assetId: theirs.id, maskAssetId: shoesMask.id },
        ]),
        staff
      )
    ).rejects.toMatchObject({ field: "products" })
    // more than 6
    expect(
      createBatchSchema.safeParse({
        mode: "compose",
        count: 1,
        aspect: "1:1",
        providerPref: "auto",
        products: Array.from({ length: 7 }, () => ({
          assetId: shirt.id,
          maskAssetId: shirtMask.id,
        })),
        characterAssetId: person.id,
        scene: "x",
      }).success
    ).toBe(false)
    const rows = await db
      .select()
      .from(generationBatchProducts)
      .where(eq(generationBatchProducts.batchId, res.batchId))
    expect(rows).toHaveLength(2)
  })

  it("an old compose batch (no product rows) reads its single product from the batch columns", async () => {
    const product = await fx.photo(staff.id, "product")
    const person = await fx.photo(staff.id, "character", 400, 400)
    const res = await createBatch(
      createBatchSchema.parse({
        mode: "compose",
        count: 1,
        aspect: "1:1",
        providerPref: "auto",
        productAssetId: product.id,
        characterAssetId: person.id,
        scene: "x",
      }),
      staff
    )
    await db
      .delete(generationBatchProducts)
      .where(eq(generationBatchProducts.batchId, res.batchId))
    expect(await getBatchProducts(res.batchId)).toEqual([
      { position: 0, assetId: product.id, maskAssetId: null, label: null },
    ])
  })

  it("background: a Kho one or a one-off upload (hidden unless saved); someone else's hidden one is refused", async () => {
    const src = await fx.photo(staff.id)
    const tpl = await fx.template("feedback", ["a"])
    const place = await fx.photo(staff.id, "background", 600, 400)
    const base = {
      mode: "feedback",
      templateId: tpl.id,
      count: 1,
      aspect: "1:1",
      providerPref: "gemini",
      sourceAssetId: src.id,
    } as const
    const res = await createBatch(
      createBatchSchema.parse({ ...base, backgroundAssetId: place.id }),
      staff
    )
    const [b] = await db
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.id, res.batchId))
    const [bg] = await db
      .select()
      .from(backgrounds)
      .where(eq(backgrounds.id, b!.backgroundId!))
    expect(bg).toMatchObject({ hidden: true, assetId: place.id })

    const other = await fx.user("staff")
    const otherSrc = await fx.photo(other.id)
    await expect(
      createBatch(
        createBatchSchema.parse({
          ...base,
          sourceAssetId: otherSrc.id,
          backgroundId: bg!.id,
        }),
        other
      )
    ).rejects.toMatchObject({ field: "backgroundId" })

    const kho = await fx.background(staff.id)
    const ok = await createBatch(
      createBatchSchema.parse({ ...base, backgroundId: kho.id }),
      staff
    )
    const [b2] = await db
      .select({ backgroundId: generationBatches.backgroundId })
      .from(generationBatches)
      .where(eq(generationBatches.id, ok.batchId))
    expect(b2?.backgroundId).toBe(kho.id)
  })

  it("schema: feedback needs a source + template, compose needs product + character + scene", () => {
    const bad = createBatchSchema.safeParse({
      mode: "compose",
      count: 25,
      aspect: "1:1",
      providerPref: "auto",
    })
    expect(bad.success).toBe(false)
    const paths = bad.error!.issues.map((i) => i.path[0])
    expect(paths).toEqual(
      expect.arrayContaining(["count", "products", "characterId", "scene"])
    )
  })

  it("retryItems: failed -> queued + job + running; other users' items are refused", async () => {
    const res = await createBatch(await feedback({ count: 2 }), staff)
    const [first, second] = res.itemIds
    await db
      .update(generationItems)
      .set({
        status: "failed",
        errorCode: "no_image",
        errorMessage: "x",
        // a run that used up its attempts: a user retry starts again from 0
        attempts: 8,
      })
      .where(eq(generationItems.id, first!))
    await db
      .update(generationItems)
      .set({ status: "done" })
      .where(eq(generationItems.id, second!))
    fx.sent.length = 0
    await expect(retryItems([first!], other)).rejects.toThrow()
    const out = await retryItems([first!, second!], staff)
    expect(out.retried).toEqual([first])
    expect(out.skipped).toEqual([second])
    expect(fx.sent.map((s) => s.data.itemId)).toEqual([first])
    const [item] = await db
      .select()
      .from(generationItems)
      .where(eq(generationItems.id, first!))
    expect(item).toMatchObject({
      status: "queued",
      errorCode: null,
      errorMessage: null,
      attempts: 0,
    })
    const [batch] = await db
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.id, res.batchId))
    expect(batch).toMatchObject({
      status: "running",
      doneCount: 1,
      failedCount: 0,
    })
  })

  it("cancelBatch: queued -> cancelled, running items untouched; batch cancelled once they finish", async () => {
    const res = await createBatch(await feedback({ count: 3 }), staff)
    await db
      .update(generationItems)
      .set({ status: "generating", startedAt: new Date() })
      .where(eq(generationItems.id, res.itemIds[0]!))
    await expect(cancelBatch(res.batchId, other)).rejects.toThrow()
    const out = await cancelBatch(res.batchId, staff)
    expect(out).toEqual({ cancelled: 2, status: "running" })
    const statuses = (
      await db
        .select({ s: generationItems.status })
        .from(generationItems)
        .where(eq(generationItems.batchId, res.batchId))
        .orderBy(asc(generationItems.idx))
    ).map((r) => r.s)
    expect(statuses).toEqual(["generating", "cancelled", "cancelled"])
  })
})
