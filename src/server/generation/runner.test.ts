// generate-item runner end to end with GATEWAY_FAKE=1 (real fake gateway, real image pipeline, real files + DB):
// done path for both providers (Gemini fake watermark removed), waiting, error policy and idempotency.
import { existsSync } from "node:fs"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { createBatchSchema, extendBatchSchema } from "@/lib/schemas/generation"
import { studio } from "@/lib/i18n/vi/studio"
import { db } from "@/server/db"
import {
  aiAccounts,
  generationBatches,
  generationItems,
} from "@/server/db/schema"
import type { GenerateImageInput } from "@/server/gateways/types"
import { isTestDbReady } from "@/server/db/test-utils"
import { readJpegExif } from "@/server/image/exif/exif-read"
import { getAsset, readAssetBuffer } from "@/server/storage/media-store"
import { resolveStoragePath } from "@/server/storage/paths"

import { extendBatch } from "./batch-extend"
import { createBatch, type BatchActor } from "./batch-service"
import type { GenerateItemJobData } from "./enqueue"
import {
  defaultRunnerDeps,
  runGenerateItem,
  WAITING_ACCOUNT,
  type RunnerDeps,
} from "./runner"
import { closeSlotPool, pickSlot } from "./scheduler"
import { generationFixtures } from "./test-helpers"

const hasDb = isTestDbReady()
const fx = generationFixtures("run")
const ctx = { signal: new AbortController().signal, log: () => {} }

describe.skipIf(!hasDb)("runGenerateItem (DB, GATEWAY_FAKE=1)", () => {
  let staff: BatchActor
  let gemini: string
  let chatgpt: string
  const requeued: { data: GenerateItemJobData; after?: number }[] = []
  let only: string[] = []

  let syncRequests = 0
  const deps: RunnerDeps = {
    ...defaultRunnerDeps,
    pickSlot: (pref, opts) => pickSlot(pref, { ...opts, onlyAccountIds: only }),
    enqueue: async (data, after) => {
      requeued.push({ data, after })
    },
    // never the real gateway sync / provider-wide pause in tests: they would rewrite other test files' rows
    syncAccounts: () => {
      syncRequests++
    },
    coolDownProvider: async () => {},
  }

  beforeAll(async () => {
    await fx.setup()
    staff = await fx.user("staff")
    gemini = (await fx.account("gemini")).id
    chatgpt = (await fx.account("chatgpt")).id
  })
  afterAll(async () => {
    await closeSlotPool()
    if (hasDb) await fx.cleanup()
  })

  async function feedbackBatch(
    provider: "gemini" | "chatgpt",
    note: string,
    count = 1
  ) {
    const tpl = await fx.template("feedback", ["from above", "on a desk"])
    const src = await fx.photo(staff.id)
    return createBatch(
      createBatchSchema.parse({
        mode: "feedback",
        templateId: tpl.id,
        count,
        aspect: "4:5",
        providerPref: provider,
        sourceAssetId: src.id,
        note,
      }),
      staff
    )
  }

  const item = async (id: string) =>
    (
      await db.select().from(generationItems).where(eq(generationItems.id, id))
    )[0]!
  const batch = async (id: string) =>
    (
      await db
        .select()
        .from(generationBatches)
        .where(eq(generationBatches.id, id))
    )[0]!

  it("Gemini feedback: done, visible watermark removed, files + EXIF saved, counters + images_today updated", async () => {
    only = [gemini]
    const res = await feedbackBatch("gemini", "[[fake:delay=5]] nữ 25 tuổi")
    const out = await runGenerateItem({ itemId: res.itemIds[0]! }, ctx, deps)
    expect(out).toMatchObject({ result: "done", provider: "gemini" })

    const it0 = await item(res.itemIds[0]!)
    expect(it0).toMatchObject({
      status: "done",
      provider: "gemini",
      aiAccountId: gemini,
      attempts: 1,
      watermarkRemoved: true,
      errorCode: null,
    })
    expect(it0.promptFinal).toContain("nữ 25 tuổi")
    expect(it0.promptFinal).not.toContain("Output aspect ratio")
    expect(it0.exif).toMatchObject({ make: expect.any(String) })
    for (const id of [
      it0.outputAssetId,
      it0.thumbAssetId,
      it0.masterAssetId,
      it0.rawAssetId,
    ]) {
      const a = await getAsset(id!)
      expect(a).not.toBeNull()
      expect(existsSync(resolveStoragePath(a!.storagePath))).toBe(true)
    }
    const output = await getAsset(it0.outputAssetId!)
    expect(output).toMatchObject({
      kind: "output",
      mime: "image/jpeg",
      ownerId: staff.id,
    })
    expect(output!.downloadName).toMatch(/^IMG_\d{8}_\d{6}\.jpg$/)
    // fake Gemini output is 4:5 at 1024 long edge (size hint) and keeps its resolution
    expect(output!.height! / output!.width!).toBeCloseTo(1.25, 1)
    const exif = readJpegExif((await readAssetBuffer(output!))!)
    expect(exif).not.toBeNull()

    expect(await batch(res.batchId)).toMatchObject({
      status: "done",
      doneCount: 1,
      failedCount: 0,
    })
    const [acc] = await db
      .select()
      .from(aiAccounts)
      .where(eq(aiAccounts.id, gemini))
    expect(acc!.imagesToday).toBe(1)

    // a second run of the same job is a no-op
    expect(
      await runGenerateItem({ itemId: res.itemIds[0]! }, ctx, deps)
    ).toMatchObject({
      result: "skipped",
      reason: "done",
    })
  })

  it("ChatGPT compose with mask, character and logo: aspect sentence, logo preset recorded", async () => {
    only = [chatgpt]
    const product = await fx.photo(staff.id, "product")
    const mask = await fx.mask(staff.id)
    const person = await fx.character(staff.id)
    const logo = await fx.logo(staff.id)
    const res = await createBatch(
      createBatchSchema.parse({
        mode: "compose",
        count: 1,
        aspect: "9:16",
        providerPref: "chatgpt",
        productAssetId: product.id,
        maskAssetId: mask.id,
        characterId: person.id,
        logoPresetId: logo.id,
        scene: "[[fake:delay=5]] đang cầm trên tay",
      }),
      staff
    )
    const out = await runGenerateItem({ itemId: res.itemIds[0]! }, ctx, deps)
    expect(out).toMatchObject({ result: "done", provider: "chatgpt" })
    const it0 = await item(res.itemIds[0]!)
    expect(it0.promptFinal).toContain(
      "Output aspect ratio 9:16 (tall portrait)."
    )
    expect(it0.promptFinal).toContain("the object outlined in red")
    expect(it0.promptFinal).toContain("Color is critical")
    expect(it0.promptFinal).toContain("Image 3 shows the person.")
    expect(it0.logoPresetId).toBe(logo.id)
    expect(it0.watermarkRemoved).toBeNull()
  })

  it("background: sent last as its own reference, after highlight, crop and person", async () => {
    only = [chatgpt]
    const product = await fx.photo(staff.id, "product")
    const mask = await fx.mask(staff.id)
    const person = await fx.character(staff.id)
    const place = await fx.background(staff.id)
    const res = await createBatch(
      createBatchSchema.parse({
        mode: "compose",
        count: 1,
        aspect: "4:5",
        providerPref: "chatgpt",
        productAssetId: product.id,
        maskAssetId: mask.id,
        characterId: person.id,
        backgroundId: place.id,
        scene: "[[fake:delay=5]] đang cầm trên tay",
      }),
      staff
    )
    expect((await batch(res.batchId)).backgroundId).toBe(place.id)
    const out = await runGenerateItem({ itemId: res.itemIds[0]! }, ctx, deps)
    expect(out).toMatchObject({ result: "done" })
    const it0 = await item(res.itemIds[0]!)
    expect(it0.promptFinal).toContain("Image 3 shows the person.")
    expect(it0.promptFinal).toContain("Image 4 shows the background location.")
    expect(it0.promptFinal).toContain("close-up crop")
  })

  it("several products: one outlined reference per product, in order, then the person", async () => {
    only = [gemini]
    const shirt = await fx.photo(staff.id, "product", 640, 800)
    const shirtMask = await fx.mask(staff.id, 640, 800)
    const bag = await fx.photo(staff.id, "product", 640, 800)
    const bagMask = await fx.mask(staff.id, 640, 800)
    const person = await fx.character(staff.id)
    const res = await createBatch(
      createBatchSchema.parse({
        mode: "compose",
        count: 1,
        aspect: "4:5",
        providerPref: "gemini",
        products: [
          { assetId: shirt.id, maskAssetId: shirtMask.id, label: "áo" },
          { assetId: bag.id, maskAssetId: bagMask.id, label: "túi xách" },
        ],
        characterId: person.id,
        scene: "[[fake:delay=5]] dạo phố",
      }),
      staff
    )
    const sent: GenerateImageInput[] = []
    const out = await runGenerateItem({ itemId: res.itemIds[0]! }, ctx, {
      ...deps,
      generateImage: (input) => {
        sent.push(input)
        return deps.generateImage(input)
      },
    })
    expect(out).toMatchObject({ result: "done" })
    expect(sent[0]!.images.map((i) => i.fileName)).toEqual([
      "product_item_1.jpg",
      "product_item_2.jpg",
      "character.jpg",
    ])
    const it0 = await item(res.itemIds[0]!)
    expect(it0.promptFinal).toContain("Image 1 is product 1: áo.")
    expect(it0.promptFinal).toContain("Image 2 is product 2: túi xách.")
    expect(it0.promptFinal).toContain("Image 3 shows the person.")
    expect(it0.promptFinal).toContain("all 2 products together")
  })

  it("Tạo thêm ảnh with an edited note: the new item's prompt uses its own note, not the batch's", async () => {
    only = [gemini]
    const res = await feedbackBatch("gemini", "nữ 25 tuổi")
    const more = await extendBatch(
      extendBatchSchema.parse({
        batchId: res.batchId,
        count: 1,
        templateId: (await batch(res.batchId)).templateId,
        note: "nam 40 tuổi",
      }),
      staff
    )
    const out = await runGenerateItem({ itemId: more.itemIds[0]! }, ctx, deps)
    expect(out).toMatchObject({ result: "done" })
    const added = await item(more.itemIds[0]!)
    expect(added.promptFinal).toContain("nam 40 tuổi")
    expect(added.promptFinal).not.toContain("nữ 25 tuổi")
  })

  it("no free slot: stays queued with a neutral waiting reason and the job is sent again later", async () => {
    only = []
    requeued.length = 0
    const res = await feedbackBatch("gemini", "x")
    const out = await runGenerateItem({ itemId: res.itemIds[0]! }, ctx, deps)
    expect(out.result).toBe("waiting")
    const it0 = await item(res.itemIds[0]!)
    expect(it0).toMatchObject({
      status: "queued",
      errorCode: WAITING_ACCOUNT,
      attempts: 0,
    })
    expect(it0.errorMessage).toBeTruthy()
    expect(requeued).toHaveLength(1)
    expect(requeued[0]!.after).toBeGreaterThan(0)
    expect((await batch(res.batchId)).status).toBe("queued")
  })

  it("usage_limit: account limited, item re-queued excluding that account", async () => {
    only = [gemini]
    requeued.length = 0
    const res = await feedbackBatch(
      "gemini",
      "[[fake:delay=1]] [fail:usage_limit]"
    )
    const out = await runGenerateItem({ itemId: res.itemIds[0]! }, ctx, deps)
    expect(out).toMatchObject({ result: "requeued", code: "usage_limit" })
    const [acc] = await db
      .select()
      .from(aiAccounts)
      .where(eq(aiAccounts.id, gemini))
    expect(acc!.status).toBe("usage_limited")
    expect(acc!.limitedUntil!.getTime()).toBeGreaterThan(Date.now())
    expect(await item(res.itemIds[0]!)).toMatchObject({
      status: "queued",
      attempts: 1,
    })
    expect(requeued[0]!.data.exclude).toContain(gemini)
    // restore for the next cases
    await db
      .update(aiAccounts)
      .set({ status: "active", limitedUntil: null })
      .where(eq(aiAccounts.id, gemini))
  })

  it("auth_failed on Gemini: that instance marked, item re-queued", async () => {
    only = [gemini]
    requeued.length = 0
    const res = await feedbackBatch(
      "gemini",
      "[[fake:delay=1]] [fail:auth_failed]"
    )
    expect(
      (await runGenerateItem({ itemId: res.itemIds[0]! }, ctx, deps)).result
    ).toBe("requeued")
    const [acc] = await db
      .select()
      .from(aiAccounts)
      .where(eq(aiAccounts.id, gemini))
    expect(acc!.status).toBe("auth_failed")
    await db
      .update(aiAccounts)
      .set({ status: "active" })
      .where(eq(aiAccounts.id, gemini))
  })

  it("auth_failed on ChatGPT: the app row is NOT marked (the gateway picked the pool account), a sync is requested", async () => {
    only = [chatgpt]
    requeued.length = 0
    syncRequests = 0
    const res = await feedbackBatch(
      "chatgpt",
      "[[fake:delay=1]] [fail:auth_failed]"
    )
    expect(
      (await runGenerateItem({ itemId: res.itemIds[0]! }, ctx, deps)).result
    ).toBe("requeued")
    const [acc] = await db
      .select()
      .from(aiAccounts)
      .where(eq(aiAccounts.id, chatgpt))
    expect(acc!.status).toBe("active")
    expect(syncRequests).toBe(1)
  })

  it("no_image / content_policy: failed with a Vietnamese reason, no retry", async () => {
    only = [gemini]
    requeued.length = 0
    const res = await feedbackBatch(
      "gemini",
      "[[fake:delay=1]] [fail:no_image]"
    )
    expect(
      (await runGenerateItem({ itemId: res.itemIds[0]! }, ctx, deps)).result
    ).toBe("failed")
    expect(await item(res.itemIds[0]!)).toMatchObject({
      status: "failed",
      errorCode: "no_image",
      errorMessage: studio.worker.noImage,
    })
    expect(requeued).toHaveLength(0)
    expect(await batch(res.batchId)).toMatchObject({
      status: "failed",
      failedCount: 1,
    })

    const cp = await feedbackBatch(
      "gemini",
      "[[fake:delay=1]] [fail:content_policy]"
    )
    await runGenerateItem({ itemId: cp.itemIds[0]! }, ctx, deps)
    expect((await item(cp.itemIds[0]!)).errorMessage).toBe(
      studio.worker.contentPolicy
    )
  })

  it("timeout: retried twice with backoff, then failed", async () => {
    only = [gemini]
    requeued.length = 0
    const res = await feedbackBatch("gemini", "[[fake:delay=1]] [fail:timeout]")
    const id = res.itemIds[0]!
    expect((await runGenerateItem({ itemId: id }, ctx, deps)).result).toBe(
      "requeued"
    )
    expect(requeued[0]).toMatchObject({ data: { itemId: id, retry: 1 } })
    expect(await runGenerateItem(requeued[0]!.data, ctx, deps)).toMatchObject({
      result: "requeued",
    })
    expect(requeued[1]).toMatchObject({ data: { itemId: id, retry: 2 } })
    expect(requeued[1]!.after!).toBeGreaterThan(requeued[0]!.after!)
    expect(await runGenerateItem(requeued[1]!.data, ctx, deps)).toMatchObject({
      result: "failed",
    })
    expect(await item(id)).toMatchObject({
      status: "failed",
      errorCode: "timeout",
      attempts: 3,
    })
  })

  it("GATEWAY_UNAVAILABLE: back to queued as waiting, job re-sent, hop not counted", async () => {
    only = [gemini]
    requeued.length = 0
    const res = await feedbackBatch(
      "gemini",
      "[[fake:delay=1]] [fail:GATEWAY_UNAVAILABLE]"
    )
    expect(
      (await runGenerateItem({ itemId: res.itemIds[0]! }, ctx, deps)).result
    ).toBe("requeued")
    expect(await item(res.itemIds[0]!)).toMatchObject({
      status: "queued",
      errorCode: WAITING_ACCOUNT,
      errorMessage: studio.worker.waitingGateway,
      attempts: 0,
    })
    expect(requeued).toHaveLength(1)
    // the instance is paused for a few minutes; restore it for the next cases
    const [acc] = await db
      .select()
      .from(aiAccounts)
      .where(eq(aiAccounts.id, gemini))
    expect(acc!.status).toBe("usage_limited")
    await db
      .update(aiAccounts)
      .set({ status: "active", limitedUntil: null, lastError: null })
      .where(eq(aiAccounts.id, gemini))
  })

  it("cancelled item is skipped", async () => {
    only = [gemini]
    const res = await feedbackBatch("gemini", "x")
    await db
      .update(generationItems)
      .set({ status: "cancelled" })
      .where(eq(generationItems.id, res.itemIds[0]!))
    expect(
      await runGenerateItem({ itemId: res.itemIds[0]! }, ctx, deps)
    ).toMatchObject({
      result: "skipped",
      reason: "cancelled",
    })
  })

  it("malformed or unknown itemId is skipped without throwing", async () => {
    expect(await runGenerateItem({ itemId: "x" }, ctx, deps)).toMatchObject({
      result: "skipped",
      reason: "missing",
    })
    expect(
      await runGenerateItem(
        { itemId: "00000000-0000-4000-8000-000000000000" },
        ctx,
        deps
      )
    ).toMatchObject({ result: "skipped", reason: "missing" })
  })
})
