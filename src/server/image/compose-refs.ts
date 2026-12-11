// Builds the reference images sent with a UGC compose request (see
// .agents/references/ugc-compose.md): `product_highlight.jpg` (object outlined
// in thick red, its own pixels untouched so the AI sees its true colors;
// outside slightly darkened and blurred) and `product_crop.jpg` (mask bounding
// box + 10% margin, original pixels), plus `focus` for batches with several
// products: the highlight cropped around the object (bounding box + 25% margin)
// so ONE image per product shows both which object it is and its details. The
// object is never tinted: a red tint
// made the AI shift the product color (all photos of a batch must match it).
// Both are JPEG q90 (no alpha) with the long edge capped at REF_MAX_EDGE: a
// full-resolution PNG of a phone photo can pass the gateways' 10 MB/image
// limit (Gemini answers 413 and the item fails for good).
import sharp, { type Sharp } from "sharp"

import { sanitizeMask } from "./upload"

export type ProductRefs = {
  highlight: Buffer
  crop: Buffer
  /** the highlight cropped around the object (several products: one reference image each) */
  focus: Buffer
  /** encoding of `highlight`, `crop` and `focus` */
  mime: "image/jpeg"
  /** Bounding box of the mask in product pixels (before the margin). */
  bbox: { left: number; top: number; width: number; height: number }
}

const RED: readonly [number, number, number] = [235, 28, 36]
const OUTSIDE_DARKEN = 0.65
const MAX_INPUT_PIXELS = 268_402_689
/** long edge of the reference images sent to the AI (more is never needed for a reference) */
export const REF_MAX_EDGE = 2048
const REF_JPEG_QUALITY = 90

function encodeRef(img: Sharp): Promise<Buffer> {
  return img
    .resize({
      width: REF_MAX_EDGE,
      height: REF_MAX_EDGE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: REF_JPEG_QUALITY, chromaSubsampling: "4:4:4" })
    .toBuffer()
}

type MaskData = { data: Buffer; width: number; height: number }

async function readMask(
  mask: Buffer,
  width: number,
  height: number
): Promise<MaskData> {
  const png = await sanitizeMask(mask, width, height)
  const { data, info } = await sharp(png)
    .extractChannel(0)
    .raw()
    .toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}

function boundingBox(mask: MaskData): ProductRefs["bbox"] | null {
  let minX = mask.width
  let minY = mask.height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < mask.height; y++) {
    const row = y * mask.width
    for (let x = 0; x < mask.width; x++) {
      if ((mask.data[row + x] ?? 0) >= 128) {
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

/**
 * Square dilation of a 0/255 mask by `radius` px, O(n) via prefix counts in
 * two separable passes (rows, then columns).
 */
function dilateBinary(
  mask: Buffer,
  width: number,
  height: number,
  radius: number
): Uint8Array {
  const horizontal = new Uint8Array(width * height)
  const prefix = new Int32Array(Math.max(width, height) + 1)
  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      prefix[x + 1] = (prefix[x] ?? 0) + ((mask[row + x] ?? 0) >= 128 ? 1 : 0)
    }
    for (let x = 0; x < width; x++) {
      const a = Math.max(0, x - radius)
      const b = Math.min(width, x + radius + 1)
      horizontal[row + x] = (prefix[b] ?? 0) - (prefix[a] ?? 0) > 0 ? 1 : 0
    }
  }
  const out = new Uint8Array(width * height)
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      prefix[y + 1] = (prefix[y] ?? 0) + (horizontal[y * width + x] ?? 0)
    }
    for (let y = 0; y < height; y++) {
      const a = Math.max(0, y - radius)
      const b = Math.min(height, y + radius + 1)
      out[y * width + x] = (prefix[b] ?? 0) - (prefix[a] ?? 0) > 0 ? 255 : 0
    }
  }
  return out
}

/** True when the mask has no "object" (white) pixel at all. */
export async function maskIsEmpty(mask: Buffer): Promise<boolean> {
  const { data } = await sharp(mask, { limitInputPixels: MAX_INPUT_PIXELS })
    .flatten({ background: "#000000" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true })
  for (let i = 0; i < data.length; i++) {
    if ((data[i] ?? 0) >= 128) return false
  }
  return true
}

/**
 * Returns null when there is no mask or it is empty (caller then sends the
 * plain product photo). The product must already be sanitized (sRGB, upright).
 */
export async function buildProductRefs(
  product: Buffer,
  mask?: Buffer
): Promise<ProductRefs | null> {
  if (!mask) return null

  const base = await sharp(product, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .toColorspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = base.info
  const m = await readMask(mask, width, height)
  const bbox = boundingBox(m)
  if (!bbox) return null

  // Outline = dilated mask minus mask; thickness scales with the image.
  const thickness = Math.max(4, Math.round(Math.min(width, height) * 0.008))
  const dilated = dilateBinary(m.data, width, height, thickness)

  const blurred = await sharp(base.data, {
    raw: { width, height, channels: 3 },
  })
    .blur(Math.max(1, Math.min(width, height) * 0.004))
    .raw()
    .toBuffer()

  const out = Buffer.alloc(width * height * 3)
  for (let p = 0, i = 0; p < width * height; p++, i += 3) {
    const inside = (m.data[p] ?? 0) >= 128
    const ring = !inside && (dilated[p] ?? 0) >= 128
    for (let c = 0; c < 3; c++) {
      let v: number
      if (inside) v = base.data[i + c] ?? 0
      else if (ring) v = RED[c] ?? 0
      else v = (blurred[i + c] ?? 0) * OUTSIDE_DARKEN
      out[i + c] = Math.round(v)
    }
  }
  const highlight = await encodeRef(
    sharp(out, { raw: { width, height, channels: 3 } })
  )
  // the outline stays inside the crop (margin >= 2x its thickness)
  const focusBox = expand(bbox, 0.25, thickness * 2, width, height)
  const focusRaw = await sharp(out, { raw: { width, height, channels: 3 } })
    .extract(focusBox)
    .raw()
    .toBuffer()
  const focus = await encodeRef(
    sharp(focusRaw, {
      raw: { width: focusBox.width, height: focusBox.height, channels: 3 },
    })
  )

  const marginX = Math.round(bbox.width * 0.1)
  const marginY = Math.round(bbox.height * 0.1)
  const left = Math.max(0, bbox.left - marginX)
  const top = Math.max(0, bbox.top - marginY)
  const right = Math.min(width, bbox.left + bbox.width + marginX)
  const bottom = Math.min(height, bbox.top + bbox.height + marginY)
  // extract first (its own pipeline), then resize: sharp applies resize before extract in one pipeline
  const cropRaw = await sharp(base.data, {
    raw: { width, height, channels: 3 },
  })
    .extract({ left, top, width: right - left, height: bottom - top })
    .raw()
    .toBuffer({ resolveWithObject: true })
  const crop = await encodeRef(
    sharp(cropRaw.data, {
      raw: {
        width: cropRaw.info.width,
        height: cropRaw.info.height,
        channels: 3,
      },
    })
  )

  return { highlight, crop, focus, mime: "image/jpeg", bbox }
}

type Box = { left: number; top: number; width: number; height: number }

/** `bbox` grown by `ratio` of its size (at least `minPx`) on each side, clamped to the image. */
function expand(
  bbox: Box,
  ratio: number,
  minPx: number,
  width: number,
  height: number
): Box {
  const mx = Math.max(minPx, Math.round(bbox.width * ratio))
  const my = Math.max(minPx, Math.round(bbox.height * ratio))
  const left = Math.max(0, bbox.left - mx)
  const top = Math.max(0, bbox.top - my)
  const right = Math.min(width, bbox.left + bbox.width + mx)
  const bottom = Math.min(height, bbox.top + bbox.height + my)
  return { left, top, width: right - left, height: bottom - top }
}
