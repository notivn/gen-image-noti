// Keeps one image sent to a gateway under its per-image byte limit (the Gemini gateway refuses > 10 MB with 413,
// which the runner can only treat as a permanent bad_request). Images already small enough are returned untouched;
// bigger ones are re-encoded as JPEG (alpha flattened on white) with a shrinking long edge until they fit.
import sharp from "sharp"

/** per-image budget, under the 10 MB limit of gateway/gemini (edit_max_image_bytes) with multipart headroom */
export const GATEWAY_IMAGE_MAX_BYTES = 9 * 1024 * 1024
const MAX_INPUT_PIXELS = 268_402_689
const START_EDGE = 4096
const MIN_EDGE = 512

export interface FittedImage {
  buffer: Buffer
  mime: string
  /** true when the bytes were re-encoded */
  changed: boolean
}

export async function fitImageBytes(
  img: { buffer: Buffer; mime: string },
  maxBytes: number = GATEWAY_IMAGE_MAX_BYTES
): Promise<FittedImage> {
  if (img.buffer.length <= maxBytes) return { ...img, changed: false }
  const meta = await sharp(img.buffer, {
    limitInputPixels: MAX_INPUT_PIXELS,
  }).metadata()
  let edge = Math.min(
    START_EDGE,
    Math.max(meta.width ?? START_EDGE, meta.height ?? START_EDGE)
  )
  let quality = 88
  let out: Buffer = img.buffer
  for (let i = 0; i < 8; i++) {
    out = await sharp(img.buffer, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize({
        width: edge,
        height: edge,
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality })
      .toBuffer()
    if (out.length <= maxBytes) break
    edge = Math.max(MIN_EDGE, Math.round(edge * 0.75))
    quality = Math.max(75, quality - 4)
  }
  return { buffer: out, mime: "image/jpeg", changed: true }
}
