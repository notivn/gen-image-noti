// Builds what ONE generation item sends to a gateway (1 item = 1 temporary chat = 1 image): the English prompt, the
// order/role of the reference images and the `size` hint. Pure (no DB, no sharp, no I/O) so it is fully unit tested;
// the runner loads the buffers in the order `imageRoles` returns. Rules: .agents/references/ugc-compose.md,
// architecture.md §5, gateway-chatgpt.md (no `size`, English aspect sentence), gateway-gemini.md (`size` WxH).
// Never put account names, customer data or internal paths into a prompt.
import type { AiProvider, AspectRatio, GenerationMode } from "@/server/db/enums"
import { GATEWAY_MAX_IMAGES } from "@/server/gateways/types"

/** compose with 2+ products: one reference per product, `product_item_1`... (compose-refs.ts `focus`) */
export type ProductItemRole = `product_item_${number}`

export type ImageRole =
  | ProductItemRole
  /** feedback: the uploaded source photo */
  | "source"
  /** compose without a mask: the plain product photo */
  | "product"
  /** product (or source) with the painted area outlined in red (compose-refs.ts) */
  | "product_highlight"
  /** close-up crop of the painted area */
  | "product_crop"
  /** the person of a compose batch */
  | "character"
  /** the fixed background / location (optional, both modes) */
  | "background"

/**
 * Reference images per request: COMPOSE_PRODUCTS_MAX products + person + background. The gateway clients send every
 * one of them (GATEWAY_MAX_IMAGES, the same number): never more, or the request fails.
 */
export const MAX_REFERENCE_IMAGES = GATEWAY_MAX_IMAGES

export function productItemRole(position: number): ProductItemRole {
  return `product_item_${position + 1}`
}

export function isProductItemRole(role: ImageRole): role is ProductItemRole {
  return role.startsWith("product_item_")
}

/** "Tạm dùng" pixel sizes per aspect ratio (Gemini turns them into an aspect sentence). */
export const GEMINI_SIZES: Record<AspectRatio, string> = {
  "1:1": "1024x1024",
  "4:5": "1080x1350",
  "3:4": "1080x1440",
  "9:16": "1080x1920",
  "16:9": "1920x1080",
}

const ASPECT_WORDS: Record<AspectRatio, string> = {
  "1:1": "square",
  "4:5": "portrait",
  "3:4": "portrait",
  "9:16": "tall portrait",
  "16:9": "landscape",
}

/** "Output aspect ratio 4:5 (portrait)." - appended for ChatGPT (gateway-chatgpt.md). */
export function aspectSentence(aspect: AspectRatio): string {
  return `Output aspect ratio ${aspect} (${ASPECT_WORDS[aspect]}).`
}

/** Width/height of an aspect ratio at the Gemini sizes (used by fake mode and the preview). */
export function sizeFor(aspect: AspectRatio): {
  width: number
  height: number
} {
  const [w, h] = GEMINI_SIZES[aspect].split("x").map(Number)
  return { width: w!, height: h! }
}

/** Fisher-Yates on a copy. `rng` returns floats in [0, 1). */
export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = items.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/**
 * One variation per item: shuffled, never repeated while count <= variations; beyond that the list is reshuffled
 * block by block (and a block never starts with the variation that ended the previous one). Empty list -> nulls.
 */
export function assignVariations(
  variations: readonly string[],
  count: number,
  rng: () => number
): (string | null)[] {
  const pool = variations.map((v) => v.trim()).filter(Boolean)
  const unique = [...new Set(pool)]
  if (unique.length === 0) return Array.from({ length: count }, () => null)
  const out: string[] = []
  while (out.length < count) {
    let block = shuffle(unique, rng)
    const last = out[out.length - 1]
    if (block.length > 1 && block[0] === last) {
      block = [...block.slice(1), block[0]!]
    }
    out.push(...block.slice(0, count - out.length))
  }
  return out
}

/**
 * "Tạo thêm ảnh": like assignVariations, but the variations the batch has NOT used yet come first (shuffled), so a
 * new run of the same template shows new scenes before any repeat. Beyond those, assignVariations fills the rest.
 */
export function assignFreshVariations(
  variations: readonly string[],
  used: readonly (string | null)[],
  count: number,
  rng: () => number
): (string | null)[] {
  const unique = [...new Set(variations.map((v) => v.trim()).filter(Boolean))]
  const seen = new Set(used.map((v) => v?.trim()).filter(Boolean))
  const fresh = shuffle(
    unique.filter((v) => !seen.has(v)),
    rng
  ).slice(0, count)
  if (fresh.length === count) return fresh
  return [...fresh, ...assignVariations(unique, count - fresh.length, rng)]
}

/** Collapse whitespace runs inside one line and trim; keeps line breaks the admin wrote. */
function tidy(text: string): string {
  return text
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/** Keep user text on one logical line: no control characters, bounded length. */
export function cleanUserText(
  text: string | null | undefined,
  max = 1000
): string {
  return (text ?? "")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
}

export interface TemplateVars {
  note: string
  scene: string
  aspect: AspectRatio
}

/** Replaces {{note}}, {{scene}}, {{aspect}} (any spacing / case). Unknown placeholders are removed. */
export function renderTemplateBody(body: string, vars: TemplateVars): string {
  return tidy(
    body.replace(/\{\{\s*([a-zA-Z_]+)\s*\}\}/g, (_m, name: string) => {
      switch (name.toLowerCase()) {
        case "note":
          return vars.note
        case "scene":
          return vars.scene
        case "aspect":
          return vars.aspect
        default:
          return ""
      }
    })
  )
}

function usesPlaceholder(body: string, name: string): boolean {
  return new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`, "i").test(body)
}

export interface PromptInput {
  mode: GenerationMode
  provider: AiProvider
  aspect: AspectRatio
  /** admin template body (may contain {{note}} {{scene}} {{aspect}}); null = no template */
  templateBody: string | null
  /** variation assigned to this item */
  variation: string | null
  /** "Ghi chú thêm" (feedback) */
  note?: string | null
  /** "Mô tả ảnh tạo ra" (compose) */
  scene?: string | null
  /** a non-empty mask was painted (highlight + crop refs are sent) */
  hasMask: boolean
  /** compose: a person image is sent */
  hasCharacter: boolean
  /** a background / location image is sent */
  hasBackground?: boolean
  /**
   * compose with 2+ products: one entry per product, in order (its reference image is `product_item_<n>`):
   * `outlined` = its painted area is marked in red, `label` = optional short name. `hasMask` is then ignored.
   */
  products?: readonly ComposeProductRef[]
}

export interface ComposeProductRef {
  outlined: boolean
  label?: string | null
}

export interface BuiltPrompt {
  prompt: string
  /** reference images in the order the gateway receives them (image[] field) */
  imageRoles: ImageRole[]
  /** Gemini only: "WxH"; ChatGPT never gets a size (it would inject a Chinese sentence) */
  size?: string
}

/**
 * Image roles in gateway order (at most MAX_REFERENCE_IMAGES, ugc-compose.md "Gửi cho AI thế nào"). Over the limit,
 * the product close-up crop is the one left out.
 */
export function imageRolesFor(
  mode: GenerationMode,
  hasMask: boolean,
  hasCharacter: boolean,
  hasBackground = false,
  productCount = 1
): ImageRole[] {
  const product: ImageRole[] =
    mode === "compose" && productCount >= 2
      ? Array.from({ length: productCount }, (_, i) => productItemRole(i))
      : hasMask
        ? ["product_highlight", "product_crop"]
        : [mode === "feedback" ? "source" : "product"]
  const roles: ImageRole[] = [...product]
  if (mode === "compose" && hasCharacter) roles.push("character")
  if (hasBackground) roles.push("background")
  if (roles.length > MAX_REFERENCE_IMAGES && roles.includes("product_crop"))
    roles.splice(roles.indexOf("product_crop"), 1)
  return roles
}

function referenceIntro(
  roles: ImageRole[],
  products: readonly ComposeProductRef[]
): string[] {
  const lines: string[] = []
  const items = roles.filter(isProductItemRole)
  if (items.length > 0) {
    const first = roles.indexOf(items[0]!) + 1
    const last = first + items.length - 1
    lines.push(
      `Images ${first} to ${last} each show one product to use (${items.length} products in total).` +
        (products.some((p) => p.outlined)
          ? " In each of them the exact product is the object outlined in red: the red outline is only a selection marker, the darkened area around it is not part of the product, and the pixels inside the outline show the product's true colors."
          : "")
    )
  }
  roles.forEach((role, i) => {
    const n = i + 1
    if (isProductItemRole(role)) {
      const k = Number(role.slice("product_item_".length))
      const p = products[k - 1]
      const label = cleanUserText(p?.label, 60)
      lines.push(
        `Image ${n} is product ${k}${label ? `: ${label}` : ""}${
          p && !p.outlined ? " (no outline: the main object of the photo)" : ""
        }.`
      )
      return
    }
    switch (role) {
      case "source":
        lines.push(
          `Image ${n} is the original photo of the product; its colors are the product's true colors.`
        )
        break
      case "product":
        lines.push(
          `Image ${n} shows a product; its colors are the product's true colors.`
        )
        break
      case "product_highlight":
        lines.push(
          `Image ${n} shows a product; the exact product is the object outlined in red. The red outline is only a selection marker and the darkened area around it is not part of the product; the pixels inside the outline show the product's true colors.`
        )
        break
      case "product_crop":
        lines.push(
          `Image ${n} is a close-up crop of the same product with its true, unedited colors. Ignore other objects around it.`
        )
        break
      case "character":
        lines.push(`Image ${n} shows the person.`)
        break
      case "background":
        lines.push(`Image ${n} shows the background location.`)
        break
    }
  })
  return lines
}

/** Always sent: the product must stay the same item (every template, old or new, gets it). */
export const PRODUCT_IDENTITY =
  "Keep the product identical to the reference: same shape, proportions, materials, pattern, logo and text."
/**
 * Always sent: every photo of a batch is a separate chat, so the only way they match each other is that each one
 * copies the reference colors exactly. Scene light may shade the product but not change its color.
 */
export const PRODUCT_COLOR =
  "Color is critical: reproduce the product's exact original colors from the reference (same hue, shade, saturation, brightness and finish) on every part of it. Do not recolor it, do not switch to another color variant, and do not let the scene lighting, white balance, filters or color grading change its color; natural shadows and highlights are fine. The product must look like the very same item in the same color in every photo of this set."
export const PRODUCT_COLOR_CHECK =
  "Final check: the product's colors must match the reference image exactly."
/** PRODUCT_IDENTITY / PRODUCT_COLOR / PRODUCT_COLOR_CHECK for a compose batch with 2+ products */
export const PRODUCTS_IDENTITY =
  "Keep every product identical to its own reference: same shape, proportions, materials, pattern, logo and text. Do not merge products, swap details between them or replace any of them with a different item."
export const PRODUCTS_COLOR =
  "Color is critical: reproduce each product's exact original colors from its own reference image (same hue, shade, saturation, brightness and finish) on every part of it. Do not recolor any product, do not switch to another color variant, and do not let the scene lighting, white balance, filters or color grading change the colors; natural shadows and highlights are fine. Every product must look like the very same item in the same color in every photo of this set."
export const PRODUCTS_COLOR_CHECK =
  "Final check: every product is present and its colors match its own reference image exactly."

/** Full prompt + image plan for one item. Deterministic for the same input. */
export function buildPrompt(input: PromptInput): BuiltPrompt {
  const products =
    input.mode === "compose" && (input.products?.length ?? 0) >= 2
      ? input.products!
      : []
  const multi = products.length >= 2
  const roles = imageRolesFor(
    input.mode,
    input.hasMask,
    input.hasCharacter,
    input.hasBackground,
    multi ? products.length : 1
  )
  const note = cleanUserText(input.note)
  const scene = cleanUserText(input.scene)
  const body = input.templateBody?.trim() ?? ""
  const rules = body
    ? renderTemplateBody(body, { note, scene, aspect: input.aspect })
    : ""
  const personIdx = roles.indexOf("character") + 1
  const backgroundIdx = roles.indexOf("background") + 1

  const parts: string[] = [...referenceIntro(roles, products)]
  if (input.mode === "compose") {
    const who = personIdx > 0 ? `the person in image ${personIdx}` : "a person"
    const sceneSentence =
      scene && !usesPlaceholder(body, "scene") ? ` Scene: ${scene}` : ""
    parts.push(
      multi
        ? `Create a realistic, natural smartphone photo (UGC style) of ${who} wearing or using all ${products.length} products together, each one clearly visible and recognizable.${sceneSentence}`
        : `Create a realistic, natural smartphone photo (UGC style) of ${who} using this product.${sceneSentence}`
    )
  } else {
    parts.push(
      "Create a new realistic, natural smartphone photo (customer feedback / UGC style) featuring this product."
    )
  }
  if (backgroundIdx > 0)
    parts.push(
      `Set the photo in the exact location of image ${backgroundIdx}: keep its layout, furniture, surfaces, colors and lighting; do not invent a different place. Only the camera angle may change slightly.`
    )
  if (multi) parts.push(PRODUCTS_IDENTITY, PRODUCTS_COLOR)
  else parts.push(PRODUCT_IDENTITY, PRODUCT_COLOR)
  if (multi ? products.some((p) => p.outlined) : input.hasMask)
    parts.push(
      multi
        ? "Do not add the red outlines or the darkening to the output."
        : "Do not add the red outline or the darkening to the output."
    )
  if (rules) parts.push(rules)
  if (input.variation?.trim())
    parts.push(
      `Variation for this photo: ${cleanUserText(input.variation, 500)}`
    )
  if (note && !usesPlaceholder(body, "note"))
    parts.push(`Additional notes: ${note}`)
  // last word before the aspect sentence: template / variation / note may talk about light or mood, never the color
  parts.push(multi ? PRODUCTS_COLOR_CHECK : PRODUCT_COLOR_CHECK)
  if (input.provider === "chatgpt") parts.push(aspectSentence(input.aspect))

  const prompt = parts.join("\n")
  return input.provider === "gemini"
    ? { prompt, imageRoles: roles, size: GEMINI_SIZES[input.aspect] }
    : { prompt, imageRoles: roles }
}
