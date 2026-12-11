// createBatch: validate references, create generation_batches + N generation_items (one shuffled template variation
// each) + the activity log row in ONE transaction, then enqueue one "generate-item" job per item (after commit, see
// jobs/boss.ts). Web only (server action + tests); the worker side lives in runner.ts / enqueue.ts.
import { randomInt } from "node:crypto"
import { and, eq, inArray, isNull } from "drizzle-orm"

import { studio as t } from "@/lib/i18n/vi/studio"
import {
  composeProductsOf,
  type CreateBatchValues,
} from "@/lib/schemas/generation"
import { actorOf, logActivity } from "@/server/audit/activity"
import { UserFacingError } from "@/server/auth/errors"
import { withTx, type DbOrTx } from "@/server/db"
import {
  assets,
  backgroundImages,
  backgrounds,
  characterImages,
  characters,
  generationBatchProducts,
  generationBatches,
  generationItems,
  logoPresets,
  promptTemplates,
} from "@/server/db/schema"
import { createRng } from "@/server/image/rng"

import { enqueueItems, markEnqueueFailed } from "./enqueue"
import { assignVariations } from "./prompt-builder"

export interface BatchActor {
  id: string
  email: string
  role: "admin" | "staff"
}

/** A user-correctable problem with the request (message is Vietnamese, safe to show; toUserMessage passes it on). */
export class GenerationInputError extends UserFacingError {
  readonly field?: string
  constructor(message: string, field?: string) {
    super(message)
    this.field = field
  }
}

export interface CreateBatchResult {
  batchId: string
  itemIds: string[]
  /** some jobs could not be queued (items marked failed, retry from the library) */
  enqueueFailed: boolean
}

type AssetRow = typeof assets.$inferSelect

async function loadOwnedAssets(
  tx: DbOrTx,
  ids: string[],
  actor: BatchActor
): Promise<Map<string, AssetRow>> {
  if (ids.length === 0) return new Map()
  const rows = await tx
    .select()
    .from(assets)
    .where(and(inArray(assets.id, ids), isNull(assets.deletedAt)))
  const map = new Map<string, AssetRow>()
  for (const r of rows) {
    // uploads belong to their uploader; admins may reuse anything
    if (actor.role === "admin" || r.ownerId === actor.id) map.set(r.id, r)
  }
  return map
}

function need(
  map: Map<string, AssetRow>,
  id: string | null,
  kinds: readonly string[],
  field: string
): AssetRow | null {
  if (!id) return null
  const row = map.get(id)
  if (!row || !kinds.includes(row.kind))
    throw new GenerationInputError(t.validation.assetMissing, field)
  return row
}

export async function createBatch(
  input: CreateBatchValues,
  actor: BatchActor,
  opts: { rng?: () => number } = {}
): Promise<CreateBatchResult> {
  const compose = input.mode === "compose"
  const created = await withTx(async (tx) => {
    // template
    let variations: string[] = []
    if (input.templateId) {
      const [tpl] = await tx
        .select()
        .from(promptTemplates)
        .where(eq(promptTemplates.id, input.templateId))
      if (!tpl || (!tpl.active && actor.role !== "admin"))
        throw new GenerationInputError(
          t.validation.templateMissing,
          "templateId"
        )
      if (tpl.mode !== input.mode)
        throw new GenerationInputError(t.validation.templateMode, "templateId")
      variations = tpl.variations
    } else if (!compose) {
      throw new GenerationInputError(
        t.validation.templateRequired,
        "templateId"
      )
    }

    // uploaded files
    const productsIn = compose ? composeProductsOf(input) : []
    const owned = await loadOwnedAssets(
      tx,
      [
        compose ? null : input.sourceAssetId,
        compose ? null : input.maskAssetId,
        ...productsIn.flatMap((p) => [p.assetId, p.maskAssetId]),
        input.characterAssetId,
        input.backgroundAssetId,
      ].filter((v): v is string => !!v),
      actor
    )
    const photoKinds = ["source", "product"] as const
    // compose: every product photo + its painted area (required for each one when there are 2+)
    const products = productsIn.map((p, i) => {
      const photo = need(owned, p.assetId, photoKinds, "products")!
      const painted = need(owned, p.maskAssetId, ["mask"], "products")
      if (
        painted &&
        (painted.width !== photo.width || painted.height !== photo.height)
      )
        throw new GenerationInputError(t.upload.errors.bad_mask, "products")
      if (!painted && productsIn.length >= 2)
        throw new GenerationInputError(
          t.validation.productMaskRequired(i + 1),
          "products"
        )
      return { photo, mask: painted, label: p.label || null }
    })
    const base = compose
      ? (products[0]?.photo ?? null)
      : need(owned, input.sourceAssetId, photoKinds, "sourceAssetId")
    if (!base)
      throw new GenerationInputError(
        compose ? t.validation.productRequired : t.validation.sourceRequired,
        compose ? "products" : "sourceAssetId"
      )
    const mask = compose
      ? (products[0]?.mask ?? null)
      : need(owned, input.maskAssetId, ["mask"], "maskAssetId")
    if (mask && (mask.width !== base.width || mask.height !== base.height))
      throw new GenerationInputError(t.upload.errors.bad_mask, "maskAssetId")

    // character (compose)
    let characterId: string | null = null
    if (compose) {
      if (input.characterAssetId) {
        const asset = need(
          owned,
          input.characterAssetId,
          ["character"],
          "characterAssetId"
        )!
        const [row] = await tx
          .insert(characters)
          .values({
            name: input.characterName || t.characters.oneOff,
            assetId: asset.id,
            createdBy: actor.id,
            // a one-off person stays out of the Kho unless the user asked to keep it
            hidden: !input.saveCharacter,
          })
          .returning({ id: characters.id })
        characterId = row!.id
        await tx
          .insert(characterImages)
          .values({ characterId: row!.id, assetId: asset.id, position: 0 })
        if (input.saveCharacter)
          await logActivity(tx, {
            actor: actorOf(actor),
            action: "character.create",
            target: {
              type: "character",
              id: characterId,
              label: input.characterName || null,
            },
          })
      } else if (input.characterId) {
        const [ch] = await tx
          .select()
          .from(characters)
          .where(eq(characters.id, input.characterId))
        if (
          !ch ||
          (ch.hidden && ch.createdBy !== actor.id && actor.role !== "admin")
        )
          throw new GenerationInputError(
            t.validation.characterMissing,
            "characterId"
          )
        characterId = ch.id
      } else {
        throw new GenerationInputError(
          t.validation.characterRequired,
          "characterId"
        )
      }
    }

    // background (optional, both modes)
    let backgroundId: string | null = null
    if (input.backgroundAssetId) {
      const asset = need(
        owned,
        input.backgroundAssetId,
        ["background"],
        "backgroundAssetId"
      )!
      const [row] = await tx
        .insert(backgrounds)
        .values({
          name: input.backgroundName || t.backgrounds.oneOff,
          assetId: asset.id,
          createdBy: actor.id,
          // a one-off background stays out of the Kho unless the user asked to keep it
          hidden: !input.saveBackground,
        })
        .returning({ id: backgrounds.id })
      backgroundId = row!.id
      await tx
        .insert(backgroundImages)
        .values({ backgroundId: row!.id, assetId: asset.id, position: 0 })
      if (input.saveBackground)
        await logActivity(tx, {
          actor: actorOf(actor),
          action: "background.create",
          target: {
            type: "background",
            id: backgroundId,
            label: input.backgroundName || null,
          },
        })
    } else if (input.backgroundId) {
      const [bg] = await tx
        .select()
        .from(backgrounds)
        .where(eq(backgrounds.id, input.backgroundId))
      if (
        !bg ||
        (bg.hidden && bg.createdBy !== actor.id && actor.role !== "admin")
      )
        throw new GenerationInputError(
          t.validation.backgroundMissing,
          "backgroundId"
        )
      backgroundId = bg.id
    }

    // logo preset
    if (input.logoPresetId) {
      const [preset] = await tx
        .select({ id: logoPresets.id })
        .from(logoPresets)
        .where(eq(logoPresets.id, input.logoPresetId))
      if (!preset)
        throw new GenerationInputError(t.validation.logoMissing, "logoPresetId")
    }

    const [batch] = await tx
      .insert(generationBatches)
      .values({
        mode: input.mode,
        ownerId: actor.id,
        templateId: input.templateId,
        userNote: input.note || null,
        sceneText: compose ? input.scene || null : null,
        count: input.count,
        aspect: input.aspect,
        providerPref: input.providerPref,
        logoPresetId: input.logoPresetId,
        sourceAssetId: compose ? null : base.id,
        productAssetId: compose ? base.id : null,
        productMaskAssetId: mask?.id ?? null,
        characterId,
        backgroundId,
        status: "queued",
      })
      .returning({ id: generationBatches.id })
    const batchId = batch!.id
    if (products.length > 0)
      await tx.insert(generationBatchProducts).values(
        products.map((p, position) => ({
          batchId,
          position,
          assetId: p.photo.id,
          maskAssetId: p.mask?.id ?? null,
          label: p.label,
        }))
      )

    const rng = opts.rng ?? createRng(randomInt(0, 2 ** 31))
    const assigned = assignVariations(variations, input.count, rng)
    const items = await tx
      .insert(generationItems)
      .values(
        assigned.map((variation, idx) => ({
          batchId,
          idx,
          variation,
          status: "queued",
          logoPresetId: input.logoPresetId,
        }))
      )
      .returning({ id: generationItems.id, idx: generationItems.idx })
    items.sort((a, b) => a.idx - b.idx)

    await logActivity(tx, {
      actor: actorOf(actor),
      action: "batch.create",
      target: { type: "generation_batch", id: batchId },
      metadata: {
        mode: input.mode,
        count: input.count,
        aspect: input.aspect,
        providerPref: input.providerPref,
        templateId: input.templateId,
        logo: !!input.logoPresetId,
        mask: !!mask,
        ...(compose ? { products: products.length } : {}),
      },
    })
    return { batchId, itemIds: items.map((i) => i.id) }
  })

  const failed = await enqueueItems(created.itemIds)
  if (failed.length > 0) await markEnqueueFailed(created.batchId, failed)
  return { ...created, enqueueFailed: failed.length > 0 }
}
