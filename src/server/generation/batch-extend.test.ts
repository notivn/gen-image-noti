// extendBatch (DB): "Tạo thêm ảnh" appends items to a batch (idx, count, status, jobs, activity log), keeps or
// overrides the prompt per item, picks unused variations first, and refuses other users / the total limit / a
// missing template or scene.
import { asc, eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { createBatchSchema, extendBatchSchema } from "@/lib/schemas/generation"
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
import { extendBatch } from "./batch-extend"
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
})
