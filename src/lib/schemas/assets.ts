// Zod schemas for the Kho (/assets): prompt templates, characters, logo presets. Shared by the client forms and the
// server actions (the server always re-validates). Vietnamese messages come from src/lib/i18n/vi/assets.ts.
import { z } from "zod"

import "./zod-locale"

import { assets as t } from "@/lib/i18n/vi/assets"
import { LOGO_GRID_SIZE } from "@/lib/logo-grid"
import {
  ASPECT_RATIOS,
  BATCH_COUNT_MAX,
  BATCH_COUNT_MIN,
  GENERATION_MODES,
  PROVIDER_PREFS,
} from "@/server/db/enums"

const v = t.validation

export const PROMPT_NAME_MAX = 80
export const PROMPT_DESCRIPTION_MAX = 300
export const PROMPT_BODY_MAX = 6000
export const VARIATION_MAX_LENGTH = 400
export const VARIATIONS_MAX = 40

export const CHARACTER_NAME_MAX = 60
export const CHARACTER_TAG_MAX = 30
export const CHARACTER_TAGS_MAX = 8
/** Sample photos (poses) per character. Tạm dùng: 12 (enough variety, bounded upload / storage). */
export const CHARACTER_IMAGES_MAX = 12

export const LOGO_NAME_MAX = 60
/** logoPlacementSchema caps padding at 0.4 (the DB allows 0.5): the stricter one wins */
export const LOGO_PADDING_MAX = 0.4

export const uuidSchema = z.uuid({ error: v.invalidId })

const nameOf = (max: number, required: string) =>
  z
    .string()
    .trim()
    .min(1, { error: required })
    .max(max, { error: v.tooLong(max) })

/**
 * Bulk paste: one variation per line. Trims, drops blank lines and bullet / numbering prefixes ("- ", "1. ", "• "),
 * removes exact duplicates (case-insensitive) and keeps the first VARIATIONS_MAX entries.
 */
export function parseVariationLines(text: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw
      .replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+/, "")
      .replace(/\s+/g, " ")
      .trim()
    if (!line) continue
    const key = line.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(line.slice(0, VARIATION_MAX_LENGTH))
    if (out.length >= VARIATIONS_MAX) break
  }
  return out
}

export const variationsSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1, { error: v.variationEmpty })
      .max(VARIATION_MAX_LENGTH, { error: v.tooLong(VARIATION_MAX_LENGTH) })
  )
  .max(VARIATIONS_MAX, { error: v.variationsMax(VARIATIONS_MAX) })

const tagsSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(CHARACTER_TAG_MAX, { error: v.tooLong(CHARACTER_TAG_MAX) })
  )
  .max(CHARACTER_TAGS_MAX, { error: v.tagsMax(CHARACTER_TAGS_MAX) })

/** Labels of a prompt template (giới tính, ngành hàng, cách dùng): studio filters by them. */
export const PROMPT_TAGS_MAX = 8

export const promptTemplateSchema = z.object({
  name: nameOf(PROMPT_NAME_MAX, v.nameRequired),
  description: z
    .string()
    .trim()
    .max(PROMPT_DESCRIPTION_MAX, { error: v.tooLong(PROMPT_DESCRIPTION_MAX) }),
  mode: z.enum(GENERATION_MODES, { error: v.modeInvalid }),
  body: z
    .string()
    .trim()
    .min(10, { error: v.bodyShort })
    .max(PROMPT_BODY_MAX, { error: v.tooLong(PROMPT_BODY_MAX) }),
  variations: variationsSchema,
  tags: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(CHARACTER_TAG_MAX, { error: v.tooLong(CHARACTER_TAG_MAX) })
    )
    .max(PROMPT_TAGS_MAX, { error: v.tagsMax(PROMPT_TAGS_MAX) })
    .default([]),
  defaultCount: z
    .number({ error: v.countRange(BATCH_COUNT_MIN, BATCH_COUNT_MAX) })
    .int({ error: v.countRange(BATCH_COUNT_MIN, BATCH_COUNT_MAX) })
    .min(BATCH_COUNT_MIN, {
      error: v.countRange(BATCH_COUNT_MIN, BATCH_COUNT_MAX),
    })
    .max(BATCH_COUNT_MAX, {
      error: v.countRange(BATCH_COUNT_MIN, BATCH_COUNT_MAX),
    }),
  defaultAspect: z.enum(ASPECT_RATIOS, { error: v.aspectInvalid }),
  providerPref: z.enum(PROVIDER_PREFS, { error: v.providerInvalid }),
  active: z.boolean(),
})
export type PromptTemplateInput = z.infer<typeof promptTemplateSchema>

export const updatePromptTemplateSchema = promptTemplateSchema.extend({
  id: uuidSchema,
})
export type UpdatePromptTemplateInput = z.infer<
  typeof updatePromptTemplateSchema
>

export const setTemplateActiveSchema = z.object({
  id: uuidSchema,
  active: z.boolean(),
})

/** /studio: star / unstar a prompt template for the signed-in user */
export const setTemplateStarSchema = z.object({
  id: uuidSchema,
  starred: z.boolean(),
})

export const restoreRevisionSchema = z.object({
  templateId: uuidSchema,
  revisionId: uuidSchema,
})

export const idOnlySchema = z.object({ id: uuidSchema })

/** "nữ, 25-30 tuổi, công sở" -> ["nữ", "25-30 tuổi", "công sở"] (trimmed, unique, capped). */
export function parseTags(text: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of text.split(/[,;\n]/)) {
    const tag = raw.replace(/\s+/g, " ").trim().slice(0, CHARACTER_TAG_MAX)
    if (!tag || seen.has(tag.toLowerCase())) continue
    seen.add(tag.toLowerCase())
    out.push(tag)
    if (out.length >= CHARACTER_TAGS_MAX) break
  }
  return out
}

/** Labels added to the catalog at once (Quản lý nhãn: "nữ, 25-30 tuổi"). */
export const CHARACTER_TAGS_ADD_MAX = 30
export const createCharacterTagsSchema = z.object({
  names: z
    .array(
      z
        .string()
        .trim()
        .min(1, { error: v.nameRequired })
        .max(CHARACTER_TAG_MAX, { error: v.tooLong(CHARACTER_TAG_MAX) })
    )
    .min(1, { error: v.nameRequired })
    .max(CHARACTER_TAGS_ADD_MAX, {
      error: v.tagsMax(CHARACTER_TAGS_ADD_MAX),
    }),
})

export const renameCharacterTagSchema = z.object({
  id: uuidSchema,
  name: z
    .string()
    .trim()
    .min(1, { error: v.nameRequired })
    .max(CHARACTER_TAG_MAX, { error: v.tooLong(CHARACTER_TAG_MAX) }),
})

/** Comma / newline separated labels -> clean list (no limit on count; see parseTags for the per-character cap). */
export function splitTagInput(text: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of text.split(/[,\n;]/)) {
    const tag = raw.replace(/\s+/g, " ").trim().slice(0, CHARACTER_TAG_MAX)
    if (!tag || seen.has(tag.toLowerCase())) continue
    seen.add(tag.toLowerCase())
    out.push(tag)
  }
  return out
}

/** Ordered sample photos of a character; the first one is the cover. */
const characterAssetIdsSchema = z
  .array(uuidSchema)
  .min(1, { error: v.imagesRequired })
  .max(CHARACTER_IMAGES_MAX, { error: v.imagesMax(CHARACTER_IMAGES_MAX) })
  .refine((ids) => new Set(ids).size === ids.length, {
    error: v.imagesDuplicate,
  })

export const createCharacterSchema = z.object({
  assetIds: characterAssetIdsSchema,
  name: nameOf(CHARACTER_NAME_MAX, v.nameRequired),
  tags: tagsSchema,
})
export type CreateCharacterInput = z.infer<typeof createCharacterSchema>

export const updateCharacterSchema = z.object({
  id: uuidSchema,
  name: nameOf(CHARACTER_NAME_MAX, v.nameRequired),
  tags: tagsSchema,
  /** new ordered photo list; omitted = keep the photos */
  assetIds: characterAssetIdsSchema.optional(),
})
export type UpdateCharacterInput = z.infer<typeof updateCharacterSchema>

/** Backgrounds (Kho -> Ảnh nền) take the same fields and limits as characters. */
export const createBackgroundSchema = createCharacterSchema
export type CreateBackgroundInput = CreateCharacterInput
export const updateBackgroundSchema = updateCharacterSchema
export type UpdateBackgroundInput = UpdateCharacterInput

/** Logo center on the image, fraction 0..1 (src/lib/logo-grid.ts: free placement). */
const center = z
  .number({ error: v.positionInvalid })
  .min(0, { error: v.positionInvalid })
  .max(1, { error: v.positionInvalid })

/**
 * Logo preset fields (placement as in src/lib/logo-grid.ts logoPlacementSchema + DB columns). The preset always stores a
 * free center (x, y); the nearest 6x6 cell is derived on the server.
 */
export const logoPresetSchema = z.object({
  name: nameOf(LOGO_NAME_MAX, v.nameRequired),
  assetId: uuidSchema,
  x: center,
  y: center,
  opacity: z
    .number({ error: v.opacityRange })
    .min(0.05, { error: v.opacityRange })
    .max(1, { error: v.opacityRange }),
  scale: z
    .number({ error: v.scaleRange })
    .min(0.1, { error: v.scaleRange })
    .max(1, { error: v.scaleRange }),
  padding: z
    .number({ error: v.paddingRange })
    .min(0, { error: v.paddingRange })
    .max(LOGO_PADDING_MAX, { error: v.paddingRange }),
  isDefault: z.boolean(),
})
export type LogoPresetInput = z.infer<typeof logoPresetSchema>

export const updateLogoPresetSchema = logoPresetSchema.extend({
  id: uuidSchema,
})
export type UpdateLogoPresetInput = z.infer<typeof updateLogoPresetSchema>

/** Values shown in the preset editor for a new preset ("Tạm dùng": center of the bottom-right cell, 80% of a cell). */
export const NEW_LOGO_PRESET = {
  x: (LOGO_GRID_SIZE - 0.5) / LOGO_GRID_SIZE,
  y: (LOGO_GRID_SIZE - 0.5) / LOGO_GRID_SIZE,
  opacity: 0.9,
  scale: 0.8,
  padding: 0.1,
  isDefault: false,
} as const

/** Sample backgrounds of the logo preview (same ratios the studio offers most). */
export const LOGO_SAMPLE_ASPECTS = ["1:1", "4:5", "9:16"] as const
export type LogoSampleAspect = (typeof LOGO_SAMPLE_ASPECTS)[number]

export const logoPreviewSchema = z.object({
  assetId: uuidSchema,
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  opacity: z.number().min(0).max(1),
  scale: z.number().min(0.1).max(1),
  padding: z.number().min(0).max(LOGO_PADDING_MAX),
  aspect: z.enum(LOGO_SAMPLE_ASPECTS),
})
export type LogoPreviewInput = z.infer<typeof logoPreviewSchema>
