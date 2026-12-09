// Logo uploads for the Kho -> Logo editor (product.md §4.5): accept PNG / WebP / SVG (JPEG tolerated, no alpha),
// rasterize SVG, keep the alpha channel, trim fully transparent edges, strip metadata and store as PNG. The stored PNG
// is what src/server/image/logo.ts composites, and its width / height feed computeLogoRect in the preview UI, so the
// preview and the exported file use the same aspect ratio.
import sharp, { type Metadata, type OutputInfo } from "sharp"

import { UploadError } from "./errors"

export const LOGO_UPLOAD_MAX_BYTES = 5 * 1024 * 1024
/** longest edge of the stored logo (a logo covers at most one 1/6 cell of a <= 8k image) */
export const LOGO_MAX_EDGE = 2048
/** SVG is rasterized so that its longest edge is this many pixels */
export const LOGO_SVG_RASTER_EDGE = 1600
/** alpha <= this counts as transparent when trimming the edges */
const TRIM_ALPHA_THRESHOLD = 8
const LOGO_MAX_INPUT_PIXELS = 50_000_000

export type LogoUploadErrorCode =
  | "unsupported_logo"
  | "logo_too_large"
  | "unsafe_svg"
  | "empty_logo"
  | "invalid_image"

export class LogoUploadError extends Error {
  constructor(
    readonly code: LogoUploadErrorCode,
    message: string,
    options?: { cause?: unknown }
  ) {
    super(message, options)
    this.name = "LogoUploadError"
  }
}

export type PreparedLogo = {
  buffer: Buffer
  mime: "image/png"
  width: number
  height: number
  /** true when transparent borders were cut off */
  trimmed: boolean
}

const ACCEPTED = new Set(["png", "webp", "svg", "jpeg"])

/**
 * SVGs are rendered by librsvg inside sharp. Refuse anything that could reach outside the file: scripts, external
 * references (href to anything but a #fragment or an inline data:image), DOCTYPE / ENTITY (XXE), <foreignObject>.
 */
export function isSafeSvg(text: string): boolean {
  const s = text.toLowerCase()
  if (/<!doctype|<!entity|<script|<foreignobject|\bon[a-z]+\s*=/.test(s))
    return false
  // character / entity references could hide "url(" or "href" from the checks below; CSS @import and
  // xml-stylesheet load external files
  if (/&#|&[a-z][a-z0-9]*;|@import|<\?xml-stylesheet/.test(s)) return false
  const refs = s.matchAll(/(?:xlink:)?href\s*=\s*["']\s*([^"']*)["']/g)
  for (const m of refs) {
    const v = m[1] ?? ""
    if (v.startsWith("#") || v.startsWith("data:image/")) continue
    return false
  }
  // url(...) in styles: only #fragments
  for (const m of s.matchAll(/url\(\s*["']?([^"')]*)/g)) {
    if (!(m[1] ?? "").startsWith("#")) return false
  }
  return true
}

export function looksLikeSvg(buffer: Buffer): boolean {
  const head = buffer
    .subarray(0, 1024)
    .toString("utf8")
    .trimStart()
    .toLowerCase()
  return (
    head.startsWith("<svg") || head.startsWith("<?xml") || head.includes("<svg")
  )
}

/** Bounding box of pixels with alpha > threshold in an RGBA buffer; null when none. */
export function opaqueBounds(
  data: Buffer,
  width: number,
  height: number,
  threshold = TRIM_ALPHA_THRESHOLD
): { left: number; top: number; width: number; height: number } | null {
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y++) {
    const row = y * width * 4
    for (let x = 0; x < width; x++) {
      if ((data[row + x * 4 + 3] ?? 0) > threshold) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return null
  return {
    left: minX,
    top: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  }
}

export async function prepareLogoUpload(buffer: Buffer): Promise<PreparedLogo> {
  if (buffer.length === 0)
    throw new LogoUploadError("unsupported_logo", "empty file")
  if (buffer.length > LOGO_UPLOAD_MAX_BYTES)
    throw new LogoUploadError(
      "logo_too_large",
      `logo is ${buffer.length} bytes`
    )

  const svg = looksLikeSvg(buffer)
  if (svg && !isSafeSvg(buffer.toString("utf8")))
    throw new LogoUploadError("unsafe_svg", "svg references external content")

  let meta: Metadata
  try {
    meta = await sharp(buffer, {
      limitInputPixels: LOGO_MAX_INPUT_PIXELS,
    }).metadata()
  } catch (err) {
    throw new LogoUploadError("unsupported_logo", "not a supported image", {
      cause: err,
    })
  }
  if (!meta.format || !ACCEPTED.has(meta.format))
    throw new LogoUploadError(
      "unsupported_logo",
      `format ${meta.format ?? "?"}`
    )
  if (meta.format === "svg" && !svg)
    throw new LogoUploadError("unsupported_logo", "svg not recognised")
  const w0 = meta.width ?? 0
  const h0 = meta.height ?? 0
  if (w0 <= 0 || h0 <= 0) throw new LogoUploadError("invalid_image", "no size")

  const density =
    meta.format === "svg"
      ? Math.min(
          2400,
          Math.max(18, (72 * LOGO_SVG_RASTER_EDGE) / Math.max(w0, h0))
        )
      : undefined

  let raw: { data: Buffer; info: OutputInfo }
  try {
    raw = await sharp(buffer, {
      limitInputPixels: LOGO_MAX_INPUT_PIXELS,
      ...(density ? { density } : {}),
    })
      .rotate()
      .toColorspace("srgb")
      .resize(LOGO_MAX_EDGE, LOGO_MAX_EDGE, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  } catch (err) {
    throw new LogoUploadError("invalid_image", "cannot decode logo", {
      cause: err,
    })
  }
  const { data, info } = raw
  const box = opaqueBounds(data, info.width, info.height)
  if (!box) throw new LogoUploadError("empty_logo", "logo is fully transparent")
  const trimmed = box.width !== info.width || box.height !== info.height

  let pipeline = sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
  if (trimmed) pipeline = pipeline.extract(box)
  const png = await pipeline.png({ compressionLevel: 9 }).toBuffer()
  return {
    buffer: png,
    mime: "image/png",
    width: box.width,
    height: box.height,
    trimmed,
  }
}

/** Re-export so the upload route maps both error kinds in one place. */
export { UploadError }
