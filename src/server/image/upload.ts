// Sanitizes user uploads (product / character / source photos and masks)
// before they are stored or sent to an AI gateway: sniff the real format with
// sharp (never trust the client MIME), auto-rotate, strip ALL metadata (GPS of
// the customer included), downscale to the max edge, re-encode to a format the
// gateways accept (JPEG or PNG).
import sharp, { type Metadata, type OutputInfo } from "sharp"

import { UploadError } from "./errors"

export const UPLOAD_MAX_BYTES = 15 * 1024 * 1024
export const UPLOAD_MAX_EDGE = 4096
/**
 * Decoder guard against decompression bombs: 100 MP still covers 48-50 MP phone photos, while a full RGB decode
 * stays around 300 MB (the web container has 1 GB).
 */
export const UPLOAD_MAX_INPUT_PIXELS = 100_000_000
/** at most this many uploads are decoded at the same time per process (each may need a few hundred MB) */
export const UPLOAD_MAX_CONCURRENT = 2

// uploads are one-shot buffers: sharp's operation cache only holds memory here
sharp.cache(false)

let running = 0
const waiting: (() => void)[] = []

/** Process-wide semaphore around the heavy decode of an upload. */
async function withUploadSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= UPLOAD_MAX_CONCURRENT)
    await new Promise<void>((resolve) => waiting.push(resolve))
  running++
  try {
    return await fn()
  } finally {
    running--
    waiting.shift()?.()
  }
}

export type SanitizedUpload = {
  buffer: Buffer
  mime: "image/jpeg" | "image/png" | "image/webp"
  ext: "jpg" | "png" | "webp"
  width: number
  height: number
}

export type SanitizeUploadOptions = {
  maxBytes?: number
  maxEdge?: number
  /** JPEG quality for photos (default 95). */
  jpegQuality?: number
}

const ACCEPTED = new Set(["jpeg", "png", "webp", "heif"])

/** True when this sharp build can decode HEVC-coded HEIF (iPhone HEIC). */
export function canDecodeHeic(): boolean {
  // Prebuilt sharp binaries ship libheif with AV1 only (HEVC is patent
  // encumbered); the actual decode attempt below is the source of truth.
  return Boolean(sharp.format.heif?.input?.buffer)
}

function isHevc(meta: Metadata): boolean {
  return meta.format === "heif" && meta.compression !== "av1"
}

export function sanitizeUpload(
  buffer: Buffer,
  options: SanitizeUploadOptions = {}
): Promise<SanitizedUpload> {
  return withUploadSlot(() => sanitizeUploadNow(buffer, options))
}

async function sanitizeUploadNow(
  buffer: Buffer,
  options: SanitizeUploadOptions
): Promise<SanitizedUpload> {
  const maxBytes = options.maxBytes ?? UPLOAD_MAX_BYTES
  const maxEdge = options.maxEdge ?? UPLOAD_MAX_EDGE
  const quality = options.jpegQuality ?? 95

  if (buffer.length === 0) {
    throw new UploadError("unsupported_format", "empty file")
  }
  if (buffer.length > maxBytes) {
    throw new UploadError(
      "too_large",
      `file is ${buffer.length} bytes, limit ${maxBytes}`
    )
  }

  let meta: Metadata
  try {
    meta = await sharp(buffer, {
      limitInputPixels: UPLOAD_MAX_INPUT_PIXELS,
    }).metadata()
  } catch (err) {
    throw new UploadError("unsupported_format", "not a supported image", err)
  }
  if (!meta.format || !ACCEPTED.has(meta.format)) {
    throw new UploadError(
      "unsupported_format",
      `format ${meta.format ?? "unknown"} is not accepted`
    )
  }
  const pixels = (meta.width ?? 0) * (meta.height ?? 0)
  if (pixels <= 0) throw new UploadError("invalid_image", "image has no size")
  if (pixels > UPLOAD_MAX_INPUT_PIXELS) {
    throw new UploadError("too_large", "image has too many pixels")
  }
  // Animated WebP: sharp decodes only the first frame by default, which is
  // what we want for a product photo.
  const base = () =>
    sharp(buffer, { limitInputPixels: UPLOAD_MAX_INPUT_PIXELS })
      .rotate()
      .toColorspace("srgb")
      .resize(maxEdge, maxEdge, { fit: "inside", withoutEnlargement: true })

  // Decode once to learn the real output size and whether alpha is used.
  let decoded: { data: Buffer; info: OutputInfo }
  try {
    decoded = await base().raw().toBuffer({ resolveWithObject: true })
  } catch (err) {
    if (isHevc(meta)) {
      throw new UploadError(
        "heic_unsupported",
        "this server cannot decode HEIC images",
        err
      )
    }
    throw new UploadError("invalid_image", "cannot decode image", err)
  }

  const { info, data } = decoded
  const channels = info.channels as 1 | 2 | 3 | 4
  const usesAlpha =
    (channels === 2 || channels === 4) && hasTransparency(data, channels)
  const pipeline = sharp(data, {
    raw: { width: info.width, height: info.height, channels },
  })

  if (usesAlpha) {
    const png = await pipeline.png({ compressionLevel: 9 }).toBuffer()
    return {
      buffer: png,
      mime: "image/png",
      ext: "png",
      width: info.width,
      height: info.height,
    }
  }
  const jpg = await pipeline
    .removeAlpha()
    .jpeg({ quality, mozjpeg: true, chromaSubsampling: "4:4:4" })
    .toBuffer()
  return {
    buffer: jpg,
    mime: "image/jpeg",
    ext: "jpg",
    width: info.width,
    height: info.height,
  }
}

function hasTransparency(data: Buffer, channels: 2 | 4): boolean {
  for (let i = channels - 1; i < data.length; i += channels) {
    if ((data[i] ?? 255) < 255) return true
  }
  return false
}

/**
 * Normalizes a painted mask to a 1-channel PNG of exactly width x height,
 * white (255) = object, black (0) = background, hard threshold at 50%.
 * Masks with real transparency use their alpha channel (painted strokes on a
 * transparent canvas); opaque masks use luminance.
 */
export function sanitizeMask(
  buffer: Buffer,
  width: number,
  height: number
): Promise<Buffer> {
  return withUploadSlot(() => sanitizeMaskNow(buffer, width, height))
}

async function sanitizeMaskNow(
  buffer: Buffer,
  width: number,
  height: number
): Promise<Buffer> {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new UploadError("invalid_image", "mask target size is invalid")
  }
  if (buffer.length === 0 || buffer.length > UPLOAD_MAX_BYTES) {
    throw new UploadError("invalid_image", "mask file size is invalid")
  }
  let decoded: { data: Buffer; info: OutputInfo }
  try {
    decoded = await sharp(buffer, { limitInputPixels: UPLOAD_MAX_INPUT_PIXELS })
      .rotate()
      .resize(width, height, { fit: "fill" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  } catch (err) {
    throw new UploadError("invalid_image", "cannot decode mask", err)
  }
  const { data } = decoded
  const useAlpha = hasTransparency(data, 4)
  const out = Buffer.alloc(width * height)
  for (let p = 0, i = 0; p < out.length; p++, i += 4) {
    const value = useAlpha
      ? (data[i + 3] ?? 0)
      : 0.299 * (data[i] ?? 0) +
        0.587 * (data[i + 1] ?? 0) +
        0.114 * (data[i + 2] ?? 0)
    out[p] = value >= 128 ? 255 : 0
  }
  return sharp(out, { raw: { width, height, channels: 1 } })
    .toColourspace("b-w")
    .png({ compressionLevel: 9 })
    .toBuffer()
}
