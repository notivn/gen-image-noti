// getStudioPrefill ("Tạo lại với cài đặt này", /studio?from=<id>) against the test DB: every setting and input comes
// back for the owner; inputs another user could not submit again (their uploads) are left out and listed as missing.
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { createBatchSchema } from "@/lib/schemas/generation"
import { db } from "@/server/db"
import { generationBatches } from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"

import { createBatch, type BatchActor } from "./batch-service"
import { getStudioPrefill, type StudioData } from "./studio-data"
import { generationFixtures } from "./test-helpers"

const hasDb = isTestDbReady()
const fx = generationFixtures("sp")

describe.skipIf(!hasDb)("getStudioPrefill (DB)", () => {
  let owner: BatchActor
  let teammate: BatchActor
  let admin: BatchActor
  let data: Pick<
    StudioData,
    "templates" | "characters" | "backgrounds" | "logos"
  >
  let feedbackTpl: { id: string }
  let logo: { id: string }

  beforeAll(async () => {
    await fx.setup()
    owner = await fx.user("staff")
    teammate = await fx.user("staff")
    admin = await fx.user("admin")
    feedbackTpl = await fx.template("feedback", ["a", "b"])
    logo = await fx.logo(admin.id)
    const tpl = (id: string, mode: "feedback" | "compose") =>
      ({ id, mode, active: true }) as StudioData["templates"][number]
    data = {
      templates: [tpl(feedbackTpl.id, "feedback")],
      characters: [],
      backgrounds: [],
      logos: [{ id: logo.id, name: "l", assetId: "x", isDefault: false }],
    }
  })
  afterAll(async () => {
    if (hasDb) await fx.cleanup()
  })

  async function feedbackBatch() {
    const src = await fx.photo(owner.id, "source", 640, 800)
    const mask = await fx.mask(owner.id, 640, 800)
    const res = await createBatch(
      createBatchSchema.parse({
        mode: "feedback",
        templateId: feedbackTpl.id,
        count: 3,
        aspect: "4:5",
        providerPref: "gemini",
        logoPresetId: logo.id,
        sourceAssetId: src.id,
        maskAssetId: mask.id,
        note: "nữ 25 tuổi",
      }),
      owner
    )
    return { batchId: res.batchId, src, mask }
  }

  it("owner: every setting, the uploaded photo and its mask", async () => {
    const { batchId, src, mask } = await feedbackBatch()
    const p = await getStudioPrefill(owner, batchId, data)
    expect(p).toEqual({
      batchId,
      mode: "feedback",
      templateId: feedbackTpl.id,
      count: 3,
      aspect: "4:5",
      providerPref: "gemini",
      logoPresetId: logo.id,
      note: "nữ 25 tuổi",
      scene: "",
      image: {
        assetId: src.id,
        width: 640,
        height: 800,
        url: `/api/media/${src.id}`,
      },
      mask: { assetId: mask.id, url: `/api/media/${mask.id}` },
      products: [],
      character: null,
      background: null,
      missing: [],
    })
  })

  it("teammate: settings yes, someone else's upload no (listed as missing)", async () => {
    const { batchId } = await feedbackBatch()
    const p = await getStudioPrefill(teammate, batchId, data)
    // team_can_view is on by default: the teammate sees the batch
    expect(p).not.toBeNull()
    expect(p!.image).toBeNull()
    expect(p!.mask).toBeNull()
    expect(p!.missing).toEqual(["photo"])
    expect(p!.note).toBe("nữ 25 tuổi")
    // admins may reuse any upload
    const a = await getStudioPrefill(admin, batchId, data)
    expect(a!.image?.assetId).toBeTruthy()
    expect(a!.mask).not.toBeNull()
  })

  it("gone template / logo and a deleted batch", async () => {
    const { batchId } = await feedbackBatch()
    const p = await getStudioPrefill(owner, batchId, {
      templates: [],
      characters: [],
      backgrounds: [],
      logos: [],
    })
    expect(p!.templateId).toBeNull()
    expect(p!.logoPresetId).toBeNull()
    expect(p!.missing).toEqual(["template", "logo"])
    await db
      .update(generationBatches)
      .set({ deletedAt: new Date() })
      .where(eq(generationBatches.id, batchId))
    expect(await getStudioPrefill(owner, batchId, data)).toBeNull()
    expect(
      await getStudioPrefill(
        owner,
        "00000000-0000-4000-8000-000000000000",
        data
      )
    ).toBeNull()
  })

  it("compose: a one-off person comes back as an uploaded photo; a Kho character by id", async () => {
    const product = await fx.photo(owner.id, "product", 500, 500)
    const person = await fx.photo(owner.id, "character", 400, 400)
    const res = await createBatch(
      createBatchSchema.parse({
        mode: "compose",
        count: 1,
        aspect: "1:1",
        providerPref: "auto",
        productAssetId: product.id,
        characterAssetId: person.id,
        scene: "đang cầm trên tay",
      }),
      owner
    )
    const p = await getStudioPrefill(owner, res.batchId, data)
    expect(p).toMatchObject({
      mode: "compose",
      scene: "đang cầm trên tay",
      note: "",
      templateId: null,
      image: { assetId: product.id },
      mask: null,
      character: { kind: "upload", image: { assetId: person.id } },
      missing: [],
    })

    const ch = await fx.character(owner.id)
    const res2 = await createBatch(
      createBatchSchema.parse({
        mode: "compose",
        count: 1,
        aspect: "1:1",
        providerPref: "auto",
        productAssetId: product.id,
        characterId: ch.id,
        scene: "x",
      }),
      owner
    )
    const withKho = await getStudioPrefill(owner, res2.batchId, {
      ...data,
      characters: [
        {
          id: ch.id,
          name: ch.name,
          tags: [],
          assetId: ch.assetId,
          width: 400,
          height: 400,
          imageIds: [ch.assetId],
          imageCount: 1,
        },
      ],
    })
    expect(withKho!.character).toEqual({ kind: "library", id: ch.id })
    // the character left the Kho (hidden / deleted): the rest is still filled
    const gone = await getStudioPrefill(owner, res2.batchId, data)
    expect(gone!.character).toBeNull()
    expect(gone!.missing).toEqual(["character"])
  })

  it("compose with several products: every photo, painted area and name, in order", async () => {
    const shirt = await fx.photo(owner.id, "product", 500, 600)
    const shirtMask = await fx.mask(owner.id, 500, 600)
    const bag = await fx.photo(owner.id, "product", 300, 300)
    const bagMask = await fx.mask(owner.id, 300, 300)
    const person = await fx.photo(owner.id, "character", 400, 400)
    const res = await createBatch(
      createBatchSchema.parse({
        mode: "compose",
        count: 1,
        aspect: "1:1",
        providerPref: "auto",
        products: [
          { assetId: shirt.id, maskAssetId: shirtMask.id, label: "áo" },
          { assetId: bag.id, maskAssetId: bagMask.id },
        ],
        characterAssetId: person.id,
        scene: "dạo phố",
      }),
      owner
    )
    const p = await getStudioPrefill(owner, res.batchId, data)
    expect(p!.image?.assetId).toBe(shirt.id)
    expect(p!.mask?.assetId).toBe(shirtMask.id)
    expect(
      p!.products.map((x) => [x.image.assetId, x.mask?.assetId, x.label])
    ).toEqual([
      [shirt.id, shirtMask.id, "áo"],
      [bag.id, bagMask.id, ""],
    ])
    expect(p!.missing).toEqual([])
    // a teammate cannot reuse someone else's uploads: none of them, listed once
    const mate = await getStudioPrefill(teammate, res.batchId, data)
    expect(mate!.products).toEqual([])
    expect(mate!.missing).toContain("photo")
  })
})
