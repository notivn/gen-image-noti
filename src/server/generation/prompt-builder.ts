// Builds what ONE generation item sends to a gateway (1 item = 1 temporary chat = 1 image): the English prompt, the
// order/role of the reference images and the `size` hint. Pure (no DB, no sharp, no I/O) so it is fully unit tested;
// the runner loads the buffers in the order `imageRoles` returns. Rules: .agents/references/ugc-compose.md,
// architecture.md §5, gateway-chatgpt.md (no `size`, English aspect sentence), gateway-gemini.md (`size` WxH).
// Never put account names, customer data or internal paths into a prompt.
import type { AiProvider, AspectRatio, GenerationMode } from "@/server/db/enums"

export type ImageRole =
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
}

export interface BuiltPrompt {
  prompt: string
  /** reference images in the order the gateway receives them (image[] field) */
  imageRoles: ImageRole[]
  /** Gemini only: "WxH"; ChatGPT never gets a size (it would inject a Chinese sentence) */
  size?: string
}

/** Image roles in gateway order (max 3, ugc-compose.md "Gửi cho AI thế nào"). */
export function imageRolesFor(
  mode: GenerationMode,
  hasMask: boolean,
  hasCharacter: boolean
): ImageRole[] {
  if (mode === "feedback") {
    return hasMask ? ["product_highlight", "product_crop"] : ["source"]
  }
  const product: ImageRole[] = hasMask
    ? ["product_highlight", "product_crop"]
    : ["product"]
  return hasCharacter ? [...product, "character"] : product
}

function referenceIntro(roles: ImageRole[]): string[] {
  const lines: string[] = []
  roles.forEach((role, i) => {
    const n = i + 1
    switch (role) {
      case "source":
        lines.push(`Image ${n} is the original photo of the product.`)
        break
      case "product":
        lines.push(`Image ${n} shows a product.`)
        break
      case "product_highlight":
        lines.push(
          `Image ${n} shows a product; the exact product is the object outlined/highlighted in red.`
        )
        break
      case "product_crop":
        lines.push(
          `Image ${n} is a close-up crop of the same product. Ignore everything outside the highlighted area.`
        )
        break
      case "character":
        lines.push(`Image ${n} shows the person.`)
        break
    }
  })
  return lines
}

/** Full prompt + image plan for one item. Deterministic for the same input. */
export function buildPrompt(input: PromptInput): BuiltPrompt {
  const roles = imageRolesFor(input.mode, input.hasMask, input.hasCharacter)
  const note = cleanUserText(input.note)
  const scene = cleanUserText(input.scene)
  const body = input.templateBody?.trim() ?? ""
  const rules = body
    ? renderTemplateBody(body, { note, scene, aspect: input.aspect })
    : ""
  const personIdx = roles.indexOf("character") + 1

  const parts: string[] = [...referenceIntro(roles)]
  if (input.mode === "compose") {
    const who = personIdx > 0 ? `the person in image ${personIdx}` : "a person"
    const sceneSentence =
      scene && !usesPlaceholder(body, "scene") ? ` Scene: ${scene}` : ""
    parts.push(
      `Create a realistic, natural smartphone photo (UGC style) of ${who} using this product.${sceneSentence}`
    )
  } else {
    parts.push(
      "Create a new realistic, natural smartphone photo (customer feedback / UGC style) featuring this product."
    )
  }
  parts.push(
    "Keep the product identical: same shape, colors, logo, text, proportions."
  )
  if (input.hasMask) parts.push("Do not add the red highlight to the output.")
  if (rules) parts.push(rules)
  if (input.variation?.trim())
    parts.push(
      `Variation for this photo: ${cleanUserText(input.variation, 500)}`
    )
  if (note && !usesPlaceholder(body, "note"))
    parts.push(`Additional notes: ${note}`)
  if (input.provider === "chatgpt") parts.push(aspectSentence(input.aspect))

  const prompt = parts.join("\n")
  return input.provider === "gemini"
    ? { prompt, imageRoles: roles, size: GEMINI_SIZES[input.aspect] }
    : { prompt, imageRoles: roles }
}
