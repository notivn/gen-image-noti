// extendBatch (DB): "Tạo tiếp" appends items to a batch (idx, count, status, jobs, activity log), keeps or
// overrides the prompt and the ratio per item, picks unused variations first, and refuses other users / the total
// limit / a missing template or scene. editRetryItem (DB): "Sửa và tạo lại" one failed image in place.
import { asc, eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import {
  createBatchSchema,
  editRetryItemSchema,
  extendBatchSchema,
} from "@/lib/schemas/generation"
import { db } from "@/server/db"
import { BATCH_TOTAL_MAX } from "@/server/db/enums"
import {
  activityLog,
  generationBatches,
  generationItems,
} from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"
import { createRng } from "@/server/image/rng"

import { BatchAccessError } from "./batch-control"
import { editRetryItem, extendBatch } from "./batch-extend"
import {
  createBatch,
  GenerationInputError,
  type BatchActor,
} from "./batch-service"
import { recomputeBatch } from "./batch-state"
import { generationFixtures } from "./test-helpers"

const hasDb = isTestDbReady()
const fx = generationFixtures("bx")

describe.skipIf(!hasDb)("extendBatch (DB)", () => {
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

  /** a finished feedback batch of 4 images (template with 5 variations) */
  async function finishedFeedback() {
    const tpl = await fx.template("feedback", ["v1", "v2", "v3", "v4", "v5"])
    const src = await fx.photo(staff.id)
    const res = await createBatch(
      createBatchSchema.parse({
        mode: "feedback",
        templateId: tpl.id,
        count: 4,
        aspect: "4:5",
        providerPref: "auto",
        sourceAssetId: src.id,
        note: "nữ 25 tuổi",
      }),
      staff,
      { rng: createRng(7) }
    )
    await db
      .update(generationItems)
      .set({ status: "done", finishedAt: new Date() })
      .where(eq(generationItems.batchId, res.batchId))
    await recomputeBatch(db, res.batchId)
    return { batchId: res.batchId, templateId: tpl.id }
  }

  const itemsOf = (batchId: string) =>
    db
      .select()
      .from(generationItems)
      .where(eq(generationItems.batchId, batchId))
      .orderBy(asc(generationItems.idx))
  const batchRow = async (id: string) =>
    (
      await db
        .select()
        .from(generationBatches)
        .where(eq(generationBatches.id, id))
    )[0]!

  it("same prompt: items appended after the last idx, count + status updated, jobs sent, unused variation first", async () => {
    const { batchId, templateId } = await finishedFeedback()
    expect((await batchRow(batchId)).status).toBe("done")
    fx.sent.length = 0
    const res = await extendBatch(
      extendBatchSchema.parse({
        batchId,
        count: 2,
        templateId,
        note: "nữ 25 tuổi",
      }),
      staff,
      { rng: createRng(1) }
    )
    expect(res).toMatchObject({ enqueueFailed: false, promptOverride: false })
    const items = await itemsOf(batchId)
    expect(items.map((i) => i.idx)).toEqual([0, 1, 2, 3, 4, 5])
    const first = new Set(items.slice(0, 4).map((i) => i.variation))
    const unused = ["v1", "v2", "v3", "v4", "v5"].find((v) => !first.has(v))
    // the one variation the first run did not use comes first
    expect(items.slice(4).map((i) => i.variation)).toContain(unused)
    expect(items.slice(4).every((i) => !i.promptOverride)).toBe(true)
    const b = await batchRow(batchId)
    expect(b).toMatchObject({
      count: 6,
      doneCount: 4,
      status: "running",
      finishedAt: null,
      userNote: "nữ 25 tuổi",
    })
    expect(fx.sent.map((s) => s.data.itemId)).toEqual(res.itemIds)
    const logs = await db
      .select()
      .from(activityLog)
      .where(eq(activityLog.targetId, batchId))
    expect(logs.map((l) => l.action)).toContain("batch.extend")
  })

  it("edited note / template: stored on the new items only, the batch keeps its own", async () => {
    const { batchId } = await finishedFeedback()
    const tpl2 = await fx.template("feedback", ["w1", "w2"])
    const res = await extendBatch(
      extendBatchSchema.parse({
        batchId,
        count: 2,
        templateId: tpl2.id,
        note: "  nam 40 tuổi ",
      }),
      staff
    )
    expect(res.promptOverride).toBe(true)
    const items = await itemsOf(batchId)
    expect(items.slice(0, 4).every((i) => !i.promptOverride)).toBe(true)
    for (const i of items.slice(4)) {
      expect(i).toMatchObject({
        promptOverride: true,
        templateId: tpl2.id,
        userNote: "nam 40 tuổi",
        sceneText: null,
      })
      expect(["w1", "w2"]).toContain(i.variation)
    }
    expect((await batchRow(batchId)).userNote).toBe("nữ 25 tuổi")
  })

  it("only the owner or an admin; deleted batches are not found", async () => {
    const { batchId, templateId } = await finishedFeedback()
    const input = extendBatchSchema.parse({ batchId, count: 1, templateId })
    await expect(extendBatch(input, other)).rejects.toBeInstanceOf(
      BatchAccessError
    )
    await expect(extendBatch(input, admin)).resolves.toMatchObject({
      itemIds: [expect.any(String)],
    })
    await db
      .update(generationBatches)
      .set({ deletedAt: new Date() })
      .where(eq(generationBatches.id, batchId))
    await expect(extendBatch(input, staff)).rejects.toBeInstanceOf(
      BatchAccessError
    )
  })

  it("feedback needs a template, the same mode; compose needs a scene", async () => {
    const { batchId } = await finishedFeedback()
    await expect(
      extendBatch(
        extendBatchSchema.parse({ batchId, count: 1, templateId: null }),
        staff
      )
    ).rejects.toMatchObject({ field: "templateId" })
    const compose = await fx.template("compose", [])
    await expect(
      extendBatch(
        extendBatchSchema.parse({ batchId, count: 1, templateId: compose.id }),
        staff
      )
    ).rejects.toThrow(/chế độ khác/)

    const product = await fx.photo(staff.id, "product")
    const ch = await fx.character(staff.id)
    const c = await createBatch(
      createBatchSchema.parse({
        mode: "compose",
        count: 1,
        aspect: "1:1",
        providerPref: "auto",
        productAssetId: product.id,
        characterId: ch.id,
        scene: "đang cầm trên tay",
      }),
      staff
    )
    await expect(
      extendBatch(
        extendBatchSchema.parse({ batchId: c.batchId, count: 1, scene: " " }),
        staff
      )
    ).rejects.toMatchObject({ field: "scene" })
    const ok = await extendBatch(
      extendBatchSchema.parse({
        batchId: c.batchId,
        count: 1,
        scene: "selfie trước gương",
      }),
      staff
    )
    expect(ok.promptOverride).toBe(true)
    const [added] = (await itemsOf(c.batchId)).slice(1)
    expect(added).toMatchObject({
      promptOverride: true,
      templateId: null,
      sceneText: "selfie trước gương",
      userNote: null,
    })
  })

  it(`refuses more than ${BATCH_TOTAL_MAX} images in one batch`, async () => {
    const { batchId, templateId } = await finishedFeedback()
    // fill the batch up to 2 free places
    const fill = BATCH_TOTAL_MAX - 2 - 4
    await db.insert(generationItems).values(
      Array.from({ length: fill }, (_, i) => ({
        batchId,
        idx: 4 + i,
        status: "done",
      }))
    )
    await db
      .update(generationBatches)
      .set({ count: BATCH_TOTAL_MAX - 2 })
      .where(eq(generationBatches.id, batchId))
    await expect(
      extendBatch(
        extendBatchSchema.parse({ batchId, count: 3, templateId }),
        staff
      )
    ).rejects.toSatisfy(
      (e) => e instanceof GenerationInputError && e.field === "count"
    )
    await extendBatch(
      extendBatchSchema.parse({ batchId, count: 2, templateId }),
      staff
    )
    expect((await batchRow(batchId)).count).toBe(BATCH_TOTAL_MAX)
    await expect(
      extendBatch(
        extendBatchSchema.parse({ batchId, count: 1, templateId }),
        staff
      )
    ).rejects.toThrow(/đã đủ/)
  })

  it("another ratio: stored on the new items only; the batch's ratio stores null", async () => {
    const { batchId, templateId } = await finishedFeedback()
    await extendBatch(
      extendBatchSchema.parse({
        batchId,
        count: 1,
        templateId,
        note: "nữ 25 tuổi",
        aspect: "9:16",
      }),
      staff
    )
    await extendBatch(
      extendBatchSchema.parse({
        batchId,
        count: 1,
        templateId,
        note: "nữ 25 tuổi",
        aspect: "4:5",
      }),
      staff
    )
    const items = await itemsOf(batchId)
    expect(items.map((i) => i.aspect)).toEqual([
      null,
      null,
      null,
      null,
      "9:16",
      null,
    ])
    // a ratio change alone is not a prompt change
    expect(items[4]!.promptOverride).toBe(false)
    expect((await batchRow(batchId)).aspect).toBe("4:5")
  })
})

describe.skipIf(!hasDb)("editRetryItem (DB)", () => {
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

  /** feedback batch of 3: image 2 failed with no_image, the others done */
  async function withFailed() {
    const tpl = await fx.template("feedback", ["v1", "v2", "v3"])
    const src = await fx.photo(staff.id)
    const res = await createBatch(
      createBatchSchema.parse({
        mode: "feedback",
        templateId: tpl.id,
        count: 3,
        aspect: "3:4",
        providerPref: "auto",
        sourceAssetId: src.id,
        note: "nữ 25 tuổi",
      }),
      staff,
      { rng: createRng(3) }
    )
    const [a, b, c] = res.itemIds
    await db
      .update(generationItems)
      .set({ status: "done", finishedAt: new Date() })
      .where(eq(generationItems.batchId, res.batchId))
    await db
      .update(generationItems)
      .set({
        status: "failed",
        attempts: 3,
        errorCode: "no_image",
        errorMessage: "AI không trả về ảnh.",
        promptFinal: "old prompt",
        finishedAt: new Date(),
      })
      .where(eq(generationItems.id, b!))
    await recomputeBatch(db, res.batchId)
    return { batchId: res.batchId, templateId: tpl.id, ids: [a!, b!, c!] }
  }

  const itemRow = async (id: string) =>
    (
      await db.select().from(generationItems).where(eq(generationItems.id, id))
    )[0]!

  it("re-queues THAT image in place with the edited note and ratio, job sent, batch running again", async () => {
    const { batchId, templateId, ids } = await withFailed()
    const before = await itemRow(ids[1]!)
    fx.sent.length = 0
    const res = await editRetryItem(
      editRetryItemSchema.parse({
        itemId: ids[1],
        templateId,
        note: "nữ 30 tuổi, cầm túi",
        aspect: "1:1",
      }),
      staff
    )
    expect(res).toMatchObject({
      batchId,
      itemId: ids[1],
      enqueueFailed: false,
      promptOverride: true,
    })
    const after = await itemRow(ids[1]!)
    expect(after).toMatchObject({
      idx: before.idx,
      status: "queued",
      attempts: 0,
      errorCode: null,
      errorMessage: null,
      promptFinal: null,
      promptOverride: true,
      templateId,
      userNote: "nữ 30 tuổi, cầm túi",
      aspect: "1:1",
      // same template: the scene stays
      variation: before.variation,
    })
    const items = await db
      .select({ id: generationItems.id })
      .from(generationItems)
      .where(eq(generationItems.batchId, batchId))
    expect(items).toHaveLength(3)
    const [b] = await db
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.id, batchId))
    expect(b).toMatchObject({ count: 3, failedCount: 0, status: "running" })
    expect(fx.sent.map((x) => x.data.itemId)).toEqual([ids[1]])
  })

  it("the batch's own prompt and ratio clear the override; another template picks one of its scenes", async () => {
    const { templateId, ids } = await withFailed()
    await editRetryItem(
      editRetryItemSchema.parse({
        itemId: ids[1],
        templateId,
        note: "nữ 25 tuổi",
        aspect: "3:4",
      }),
      staff
    )
    expect(await itemRow(ids[1]!)).toMatchObject({
      promptOverride: false,
      templateId: null,
      userNote: null,
      aspect: null,
    })

    const { ids: ids2 } = await withFailed()
    const tpl2 = await fx.template("feedback", ["w1"])
    await editRetryItem(
      editRetryItemSchema.parse({
        itemId: ids2[1],
        templateId: tpl2.id,
        note: "nữ 25 tuổi",
      }),
      staff
    )
    expect(await itemRow(ids2[1]!)).toMatchObject({
      promptOverride: true,
      templateId: tpl2.id,
      variation: "w1",
    })
  })

  it("only a failed image, only the owner", async () => {
    const { templateId, ids } = await withFailed()
    await expect(
      editRetryItem(
        editRetryItemSchema.parse({ itemId: ids[0], templateId, note: "x" }),
        staff
      )
    ).rejects.toThrow(/không còn lỗi/)
    await expect(
      editRetryItem(
        editRetryItemSchema.parse({ itemId: ids[1], templateId, note: "x" }),
        other
      )
    ).rejects.toBeInstanceOf(BatchAccessError)
    expect((await itemRow(ids[1]!)).status).toBe("failed")
  })
})
