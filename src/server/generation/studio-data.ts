// Read model of the /studio page: prompt templates (with what the form needs: defaults, variation count, prompt
// body for "Xem prompt"), characters, backgrounds and logo presets of the Kho, AI-account availability for the estimate / empty
// states, and the upload size limit. No secrets (accounts are only counted). Framework-free.
// Also the "Tạo lại với cài đặt này" pre-fill (/studio?from=<batchId>): an old batch's settings and input files, with
// the library's visibility rules and the same reuse rules as createBatch (uploads belong to their uploader).
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm"

import { db } from "@/server/db"
import type {
  AiProvider,
  AspectRatio,
  GenerationMode,
  ProviderPref,
} from "@/server/db/enums"
import {
  aiAccounts,
  assets,
  backgroundImages,
  backgrounds,
  characterImages,
  characters,
  generationBatches,
  logoPresets,
  promptTemplates,
} from "@/server/db/schema"
import { findVisibleBatch } from "@/server/services/library"
import { listStarredTemplateIds } from "@/server/services/template-stars"
import { getSetting } from "@/server/settings/app-settings"

import { getBatchProducts } from "./batch-products"
import { listUsableAccounts } from "./scheduler"
import { ensureCharactersSeeded } from "@/server/seed/characters-seed"
import { ensureAllPromptTemplatesSeeded } from "@/server/seed/prompt-library-seed"

export interface StudioTemplate {
  id: string
  mode: GenerationMode
  name: string
  description: string
  body: string
  /** non-empty variation lines (English, shown in "Xem prompt") */
  variations: string[]
  variationCount: number
  /** labels (giới tính, ngành hàng, cách dùng): the picker filters by them */
  tags: string[]
  defaultCount: number
  defaultAspect: AspectRatio
  providerPref: ProviderPref
  previewAssetId: string | null
  active: boolean
  /** the viewer starred it: listed first in the picker */
  starred: boolean
}

export interface StudioCharacter {
  id: string
  name: string
  tags: string[]
  assetId: string
  width: number | null
  height: number | null
  /** sample photos (poses), cover first; each image of a batch picks one */
  imageIds: string[]
  imageCount: number
}

/** A background of the Kho: same shape as a character (photos = angles of the place). */
export type StudioBackground = StudioCharacter

export interface StudioLogo {
  id: string
  name: string
  assetId: string
  isDefault: boolean
}

export interface StudioAccounts {
  /** enabled accounts per provider (any health) */
  configured: Record<AiProvider, number>
  /** accounts that can take work right now per provider */
  usable: Record<AiProvider, number>
}

export interface StudioData {
  templates: StudioTemplate[]
  characters: StudioCharacter[]
  backgrounds: StudioBackground[]
  logos: StudioLogo[]
  accounts: StudioAccounts
  maxUploadEdge: number
  /** image_processing.synthidRemoval: the summary says whether invisible watermarks are processed */
  synthidRemoval: boolean
}

export async function getStudioData(viewer: {
  id: string
  role: "admin" | "staff"
}): Promise<StudioData> {
  // first visit straight to /studio on a fresh install: make sure the starter templates exist (no-op afterwards)
  await ensureAllPromptTemplatesSeeded()
  // the 6 starter characters of a fresh install (never throws)
  await ensureCharactersSeeded()
  const [templates, chars, bgs, logos, enabled, usable, settings, starred] =
    await Promise.all([
      db
        .select({
          id: promptTemplates.id,
          mode: promptTemplates.mode,
          name: promptTemplates.name,
          description: promptTemplates.description,
          body: promptTemplates.body,
          variations: promptTemplates.variations,
          tags: promptTemplates.tags,
          defaultCount: promptTemplates.defaultCount,
          defaultAspect: promptTemplates.defaultAspect,
          providerPref: promptTemplates.providerPref,
          previewAssetId: promptTemplates.previewAssetId,
          active: promptTemplates.active,
        })
        .from(promptTemplates)
        .where(
          viewer.role === "admin" ? undefined : eq(promptTemplates.active, true)
        )
        .orderBy(
          desc(promptTemplates.active),
          asc(promptTemplates.sort),
          asc(promptTemplates.name)
        ),
      db
        .select({
          id: characters.id,
          name: characters.name,
          tags: characters.tags,
          assetId: characters.assetId,
          width: assets.width,
          height: assets.height,
          imageIds: sql<
            string[]
          >`array(select ci.asset_id::text from ${characterImages} ci
            join ${assets} a2 on a2.id = ci.asset_id and a2.deleted_at is null
            where ci.character_id = "characters"."id" order by ci.position, ci.created_at)`,
        })
        .from(characters)
        .innerJoin(assets, eq(assets.id, characters.assetId))
        .where(eq(characters.hidden, false))
        .orderBy(desc(characters.createdAt)),
      db
        .select({
          id: backgrounds.id,
          name: backgrounds.name,
          tags: backgrounds.tags,
          assetId: backgrounds.assetId,
          width: assets.width,
          height: assets.height,
          imageIds: sql<
            string[]
          >`array(select gi.asset_id::text from ${backgroundImages} gi
            join ${assets} a2 on a2.id = gi.asset_id and a2.deleted_at is null
            where gi.background_id = "backgrounds"."id" order by gi.position, gi.created_at)`,
        })
        .from(backgrounds)
        .innerJoin(assets, eq(assets.id, backgrounds.assetId))
        .where(eq(backgrounds.hidden, false))
        .orderBy(desc(backgrounds.createdAt)),
      db
        .select({
          id: logoPresets.id,
          name: logoPresets.name,
          assetId: logoPresets.assetId,
          isDefault: logoPresets.isDefault,
        })
        .from(logoPresets)
        .orderBy(desc(logoPresets.isDefault), asc(logoPresets.name)),
      db
        .select({ provider: aiAccounts.provider })
        .from(aiAccounts)
        .where(and(eq(aiAccounts.enabled, true))),
      listUsableAccounts("auto"),
      getSetting("image_processing"),
      listStarredTemplateIds(viewer.id),
    ])

  const withImages = (rows: typeof chars) =>
    rows.map(({ imageIds, ...c }) => {
      const ids = imageIds?.length ? imageIds : [c.assetId]
      return { ...c, imageIds: ids, imageCount: ids.length }
    })
  const count = (rows: { provider: string }[]) => ({
    chatgpt: rows.filter((r) => r.provider === "chatgpt").length,
    gemini: rows.filter((r) => r.provider === "gemini").length,
  })

  return {
    // starred first (stable: keeps active / sort / name order inside each group)
    templates: templates
      .map(({ variations, ...r }) => {
        const lines = variations.map((v) => v.trim()).filter(Boolean)
        return {
          ...r,
          mode: r.mode as GenerationMode,
          defaultAspect: r.defaultAspect as AspectRatio,
          providerPref: r.providerPref as ProviderPref,
          variations: lines,
          variationCount: lines.length,
          starred: starred.has(r.id),
        }
      })
      .sort((a, b) => Number(b.starred) - Number(a.starred)),
    characters: withImages(chars),
    backgrounds: withImages(bgs),
    logos,
    accounts: { configured: count(enabled), usable: count(usable) },
    maxUploadEdge: settings.maxUploadEdge,
    synthidRemoval: settings.synthidRemoval,
  }
}

// ---------------------------------------------------------------------------------------------------------------
// "Tạo lại với cài đặt này"
// ---------------------------------------------------------------------------------------------------------------

export interface PrefillImage {
  assetId: string
  width: number
  height: number
  /** /api/media/<id> (same shape as an upload answer) */
  url: string
}

export type PrefillCharacter =
  | { kind: "library"; id: string }
  /** a one-off person of that batch (hidden character): reused as an uploaded photo */
  | { kind: "upload"; image: PrefillImage }
  | null

/** Same choice for the optional background (null = none). */
export type PrefillBackground = PrefillCharacter

/** What could not be restored (the form shows one short note per entry). */
export type PrefillMissing =
  "photo" | "mask" | "character" | "background" | "template" | "logo"

export interface StudioBatchPrefill {
  batchId: string
  mode: GenerationMode
  templateId: string | null
  count: number
  aspect: AspectRatio
  providerPref: ProviderPref
  logoPresetId: string | null
  note: string
  scene: string
  /** source (feedback) or first product (compose) photo, already uploaded */
  image: PrefillImage | null
  mask: { assetId: string; url: string } | null
  /** compose: every product that could be reused, in order (the first one is `image` / `mask`) */
  products: PrefillProduct[]
  character: PrefillCharacter
  background: PrefillBackground
  missing: PrefillMissing[]
}

export interface PrefillProduct {
  image: PrefillImage
  mask: { assetId: string; url: string } | null
  label: string
}

const mediaUrl = (id: string) => `/api/media/${id}`

/**
 * Settings + inputs of a batch the viewer may see, ready for the Studio form; null when the batch does not exist, is
 * deleted or is not visible. Inputs the viewer could not submit again (deleted, another user's upload for staff,
 * hidden character of someone else, inactive template, removed logo) are left out and listed in `missing`.
 */
export async function getStudioPrefill(
  viewer: { id: string; role: "admin" | "staff" },
  batchId: string,
  data: Pick<StudioData, "templates" | "characters" | "backgrounds" | "logos">
): Promise<StudioBatchPrefill | null> {
  const visible = await findVisibleBatch(viewer, batchId)
  if (!visible) return null
  const [b] = await db
    .select({
      mode: generationBatches.mode,
      templateId: generationBatches.templateId,
      userNote: generationBatches.userNote,
      sceneText: generationBatches.sceneText,
      count: generationBatches.count,
      aspect: generationBatches.aspect,
      providerPref: generationBatches.providerPref,
      logoPresetId: generationBatches.logoPresetId,
      sourceAssetId: generationBatches.sourceAssetId,
      maskAssetId: generationBatches.productMaskAssetId,
      characterId: generationBatches.characterId,
      backgroundId: generationBatches.backgroundId,
    })
    .from(generationBatches)
    .where(eq(generationBatches.id, batchId))
    .limit(1)
  if (!b) return null
  const mode = b.mode as GenerationMode
  const compose = mode === "compose"
  const missing: PrefillMissing[] = []

  const [character] =
    compose && b.characterId
      ? await db
          .select({
            id: characters.id,
            hidden: characters.hidden,
            createdBy: characters.createdBy,
            assetId: characters.assetId,
          })
          .from(characters)
          .where(eq(characters.id, b.characterId))
          .limit(1)
      : []

  const [background] = b.backgroundId
    ? await db
        .select({
          id: backgrounds.id,
          hidden: backgrounds.hidden,
          createdBy: backgrounds.createdBy,
          assetId: backgrounds.assetId,
        })
        .from(backgrounds)
        .where(eq(backgrounds.id, b.backgroundId))
        .limit(1)
    : []

  const batchProducts = compose ? await getBatchProducts(batchId) : []
  const photoId = compose
    ? (batchProducts[0]?.assetId ?? null)
    : b.sourceAssetId
  const maskAssetId = compose
    ? (batchProducts[0]?.maskAssetId ?? null)
    : b.maskAssetId
  const ids = [
    photoId,
    maskAssetId,
    ...batchProducts.flatMap((p) => [p.assetId, p.maskAssetId]),
    character?.hidden ? character.assetId : null,
    background?.hidden ? background.assetId : null,
  ].filter((x): x is string => !!x)
  const rows = ids.length
    ? await db
        .select({
          id: assets.id,
          kind: assets.kind,
          width: assets.width,
          height: assets.height,
          ownerId: assets.ownerId,
        })
        .from(assets)
        .where(and(inArray(assets.id, ids), isNull(assets.deletedAt)))
    : []
  // same rule as createBatch: uploads belong to their uploader, admins may reuse anything
  const usable = (id: string | null, kinds: readonly string[]) => {
    const r = id ? rows.find((x) => x.id === id) : undefined
    if (!r || !kinds.includes(r.kind) || !r.width || !r.height) return null
    if (viewer.role !== "admin" && r.ownerId !== viewer.id) return null
    return r as typeof r & { width: number; height: number }
  }

  const photoOf = (id: string | null): PrefillImage | null => {
    const row = usable(id, ["source", "product"])
    return row
      ? {
          assetId: row.id,
          width: row.width,
          height: row.height,
          url: mediaUrl(row.id),
        }
      : null
  }
  const maskOf = (id: string | null, photo: PrefillImage | null) => {
    const row = photo ? usable(id, ["mask"]) : null
    return row && row.width === photo!.width && row.height === photo!.height
      ? { assetId: row.id, url: mediaUrl(row.id) }
      : null
  }

  // compose: each product that is still usable (a lost one is left out); feedback: the source photo
  const products: PrefillProduct[] = []
  let lostPhoto = false
  let lostMask = false
  for (const p of batchProducts) {
    const photo = photoOf(p.assetId)
    if (!photo) {
      lostPhoto = true
      continue
    }
    const painted = maskOf(p.maskAssetId, photo)
    if (p.maskAssetId && !painted) lostMask = true
    products.push({ image: photo, mask: painted, label: p.label ?? "" })
  }
  const image: PrefillImage | null = compose
    ? (products[0]?.image ?? null)
    : photoOf(photoId)
  const mask = compose
    ? (products[0]?.mask ?? null)
    : maskOf(maskAssetId, image)
  if (compose ? lostPhoto : photoId && !image) missing.push("photo")
  if (compose ? lostMask : maskAssetId && !mask && image) missing.push("mask")

  let pickedCharacter: PrefillCharacter = null
  if (compose && b.characterId) {
    if (character && !character.hidden) {
      if (data.characters.some((c) => c.id === character.id))
        pickedCharacter = { kind: "library", id: character.id }
    } else if (character) {
      const row = usable(character.assetId, ["character"])
      if (row)
        pickedCharacter = {
          kind: "upload",
          image: {
            assetId: row.id,
            width: row.width,
            height: row.height,
            url: mediaUrl(row.id),
          },
        }
    }
    if (!pickedCharacter) missing.push("character")
  } else if (compose) {
    missing.push("character")
  }

  let pickedBackground: PrefillBackground = null
  if (b.backgroundId) {
    if (background && !background.hidden) {
      if (data.backgrounds.some((g) => g.id === background.id))
        pickedBackground = { kind: "library", id: background.id }
    } else if (background) {
      const row = usable(background.assetId, ["background"])
      if (row)
        pickedBackground = {
          kind: "upload",
          image: {
            assetId: row.id,
            width: row.width,
            height: row.height,
            url: mediaUrl(row.id),
          },
        }
    }
    if (!pickedBackground) missing.push("background")
  }

  const tpl = b.templateId
    ? data.templates.find((t) => t.id === b.templateId)
    : undefined
  // `data.templates` already holds only what this viewer may use (staff: active ones)
  const templateId = tpl && tpl.mode === mode ? tpl.id : null
  if (b.templateId && !templateId) missing.push("template")
  if (!b.templateId && !compose) missing.push("template")

  const logoPresetId =
    b.logoPresetId && data.logos.some((l) => l.id === b.logoPresetId)
      ? b.logoPresetId
      : null
  if (b.logoPresetId && !logoPresetId) missing.push("logo")

  return {
    batchId,
    mode,
    templateId,
    count: b.count,
    aspect: b.aspect as AspectRatio,
    providerPref: b.providerPref as ProviderPref,
    logoPresetId,
    note: compose ? "" : (b.userNote ?? ""),
    scene: compose ? (b.sceneText ?? "") : "",
    image,
    mask,
    products,
    character: pickedCharacter,
    background: pickedBackground,
    missing,
  }
}
