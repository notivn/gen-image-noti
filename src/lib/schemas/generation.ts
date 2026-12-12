// Zod schema of the Studio form (client) and createBatchAction (server): one batch of 1-20 images in "feedback" or
// "compose" mode. Field-level messages are Vietnamese (src/lib/i18n/vi/studio.ts). Safe to import anywhere.
import { z } from "zod"

import "./zod-locale"

import { studio as t } from "@/lib/i18n/vi/studio"
import {
  ASPECT_RATIOS,
  BATCH_COUNT_MAX,
  BATCH_COUNT_MIN,
  BATCH_TOTAL_MAX,
  COMPOSE_PRODUCTS_MAX,
  GENERATION_MODES,
  PRODUCT_LABEL_MAX,
  PROVIDER_PREFS,
} from "@/server/db/enums"

// value sets re-exported for client components (they may not import @/server/** at runtime)
export {
  ASPECT_RATIOS,
  BATCH_COUNT_MAX,
  BATCH_COUNT_MIN,
  BATCH_TOTAL_MAX,
  COMPOSE_PRODUCTS_MAX,
  PRODUCT_LABEL_MAX,
  PROVIDER_PREFS,
}

/** "Ghi chú thêm" / "Mô tả" max length */
export const GENERATION_TEXT_MAX = 1000

/** quick-pick counts on the stepper (product.md §4.1) */
export const QUICK_COUNTS = [1, 4, 8, 12, 20] as const

const id = z.uuid()
const optionalId = id.nullable().default(null)
const text = z
  .string()
  .trim()
  .max(GENERATION_TEXT_MAX, { error: t.validation.textTooLong })
  .default("")

/** one product photo of a "Ghép UGC" batch, with its painted area and an optional short name */
export const composeProductSchema = z.object({
  assetId: id,
  maskAssetId: optionalId,
  label: z
    .string()
    .trim()
    .max(PRODUCT_LABEL_MAX, { error: t.validation.productLabelTooLong })
    .default(""),
})

export type ComposeProductInput = z.output<typeof composeProductSchema>

export const createBatchSchema = z
  .object({
    mode: z.enum(GENERATION_MODES),
    templateId: optionalId,
    /** "Ghi chú thêm" (feedback) */
    note: text,
    /** "Mô tả ảnh tạo ra" (compose) */
    scene: text,
    count: z
      .number({ error: t.validation.count })
      .int({ error: t.validation.count })
      .min(BATCH_COUNT_MIN, { error: t.validation.count })
      .max(BATCH_COUNT_MAX, { error: t.validation.count }),
    aspect: z.enum(ASPECT_RATIOS),
    providerPref: z.enum(PROVIDER_PREFS),
    logoPresetId: optionalId,
    /** feedback: the uploaded source photo */
    sourceAssetId: optionalId,
    /** compose: the product photos (1-COMPOSE_PRODUCTS_MAX), each with its painted area; 2+ need a mask each */
    products: z
      .array(composeProductSchema)
      .max(COMPOSE_PRODUCTS_MAX, { error: t.validation.productsTooMany })
      .default([]),
    /** compose, older clients: one product photo (used when `products` is empty) */
    productAssetId: optionalId,
    /** painted mask of the source (feedback) or of `productAssetId` (compose, older clients), same size as it */
    maskAssetId: optionalId,
    /** compose: a character of the Kho ... */
    characterId: optionalId,
    /** ... or a one-off uploaded person photo */
    characterAssetId: optionalId,
    /** one-off character: keep it in the Kho */
    saveCharacter: z.boolean().default(false),
    characterName: z
      .string()
      .trim()
      .max(80, { error: t.validation.characterNameTooLong })
      .default(""),
    /** optional fixed background (both modes): a background of the Kho ... */
    backgroundId: optionalId,
    /** ... or a one-off uploaded background photo */
    backgroundAssetId: optionalId,
    /** one-off background: keep it in the Kho */
    saveBackground: z.boolean().default(false),
    backgroundName: z
      .string()
      .trim()
      .max(80, { error: t.validation.backgroundNameTooLong })
      .default(""),
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message })
    if (v.mode === "feedback") {
      if (!v.sourceAssetId) issue("sourceAssetId", t.validation.sourceRequired)
      if (!v.templateId) issue("templateId", t.validation.templateRequired)
    } else {
      if (v.products.length === 0 && !v.productAssetId)
        issue("products", t.validation.productRequired)
      if (v.products.length >= 2)
        v.products.forEach((p, i) => {
          if (!p.maskAssetId)
            issue("products", t.validation.productMaskRequired(i + 1))
        })
      if (!v.characterId && !v.characterAssetId)
        issue("characterId", t.validation.characterRequired)
      if (!v.scene) issue("scene", t.validation.sceneRequired)
    }
  })

export type CreateBatchInput = z.input<typeof createBatchSchema>

/** The compose products of a request: `products`, or the single legacy `productAssetId` + `maskAssetId`. */
export function composeProductsOf(
  v: Pick<CreateBatchValues, "products" | "productAssetId" | "maskAssetId">
): ComposeProductInput[] {
  if (v.products.length > 0) return v.products
  return v.productAssetId
    ? [{ assetId: v.productAssetId, maskAssetId: v.maskAssetId, label: "" }]
    : []
}

/** Template, text and ratio of a "Tạo tiếp" run or of one "Sửa và tạo lại" image (the batch page dialogs). */
const promptEditFields = {
  templateId: optionalId,
  /** "Ghi chú thêm" (feedback) */
  note: text,
  /** "Mô tả ảnh tạo ra" (compose) */
  scene: text,
  /** null = the batch's ratio */
  aspect: z.enum(ASPECT_RATIOS).nullable().default(null),
}

/**
 * "Tạo tiếp" on a batch page: N more images in the SAME batch (same photos, character, background, provider, logo),
 * with the template, the text and the ratio of the batch or edited ones. Which of template / note / scene is
 * required depends on the batch mode (feedback: template; compose: scene), checked by the service (and the dialog).
 */
export const extendBatchSchema = z.object({
  batchId: id,
  count: z
    .number({ error: t.validation.count })
    .int({ error: t.validation.count })
    .min(BATCH_COUNT_MIN, { error: t.validation.count })
    .max(BATCH_COUNT_MAX, { error: t.validation.count }),
  ...promptEditFields,
})

export type ExtendBatchInput = z.input<typeof extendBatchSchema>
export type ExtendBatchValues = z.output<typeof extendBatchSchema>

/** "Sửa và tạo lại" one failed image IN its batch: same inputs, maybe another template / text / ratio. */
export const editRetryItemSchema = z.object({
  itemId: id,
  ...promptEditFields,
})

export type EditRetryItemInput = z.input<typeof editRetryItemSchema>
export type EditRetryItemValues = z.output<typeof editRetryItemSchema>
export type CreateBatchValues = z.output<typeof createBatchSchema>

/**
 * /studio query string pre-fill: mode, template, count, character, background, and `from` = id of a batch whose settings and
 * inputs are copied ("Tạo lại với cài đặt này").
 */
export function parseStudioPrefill(
  q: Record<string, string | string[] | undefined>
): {
  mode: "feedback" | "compose"
  templateId: string | null
  count: number | null
  characterId: string | null
  backgroundId: string | null
  fromBatchId: string | null
} {
  const one = (k: string) => {
    const v = q[k]
    return Array.isArray(v) ? v[0] : v
  }
  const uuid = (v: string | undefined) =>
    v && id.safeParse(v).success ? v : null
  const n = Number(one("count"))
  return {
    mode: one("mode") === "compose" ? "compose" : "feedback",
    templateId: uuid(one("template")),
    count:
      Number.isInteger(n) && n >= BATCH_COUNT_MIN && n <= BATCH_COUNT_MAX
        ? n
        : null,
    characterId: uuid(one("character")),
    backgroundId: uuid(one("background")),
    fromBatchId: uuid(one("from")),
  }
}
