// Post-processing of ONE generated image. Fixed order (do not reorder):
//
//   raw bytes (full size, from the gateway)
//   -> [gemini + enabled] removeGeminiWatermarks on the RAW bytes (fail-open)
//   -> master PNG: rotate, sRGB, no metadata (stored, never downloadable)
//   -> [optional] logo composite on master pixels (6x6 grid, alpha * opacity)
//   -> JPEG q95 mozjpeg 4:4:4, no metadata
//   -> writeImageExif AFTER the JPEG encode (encoding drops metadata)
//   -> WebP thumbnail 512 px from the same lossless pixels (never from the JPG)
//   -> verifyOutput
//
// No resize of the result, no re-compression chain: every export starts from
// the master (renderFromMaster is reused for output_versions). Visible Gemini
// marks are removed in step 1; invisible watermarks (SynthID) are optionally
// removed in step 2 via the raiw-gateway (diffusion regeneration, research).
import sharp from "sharp"

import type { LogoPlacement } from "@/lib/logo-grid"

import {
  pickPhoneProfileFrom,
  randomTakenAt,
  exifValuesFor,
  type DeviceProfile,
} from "./exif/camera-profiles"
import {
  exifDateString,
  exifOffsetString,
  writeImageExif,
  type ExifValues,
} from "./exif/exif-writer"
import { DEFAULT_EXIF_TIME_ZONE, timeZoneOffsetMinutes } from "./exif/time-zone"
import { ImagePipelineError } from "./errors"
import { prepareLogoOverlay, type LogoInput } from "./logo"
import { createRng, mixSeed } from "./rng"
import { renderExifThumb, renderWebpThumb, type RawImage } from "./thumbnail"
import { verifyOutput } from "./verify"
import { removeSynthId, type SynthIdOutcome } from "./synthid-removal"
import { removeGeminiWatermarks } from "./watermark"

export type ImageProvider = "chatgpt" | "gemini"

export type ExifOptions = {
  /** Enabled phone device ids (PHONE_DEVICE_OPTIONS ids). Empty = all. */
  devices?: string[]
  /** Taken-at is drawn within this many past days (default setting 30). */
  daysBack: number
  /**
   * Seed shared by the whole BATCH: same seed => same base time and step, so
   * items (by `sequence`) never share a second and are in order.
   */
  seed: number
  /** Index of the item in the batch (0..19). Also varies the device. */
  sequence: number
  /** "Now" for deterministic tests. */
  now?: Date
  /**
   * Fixed capture time (re-render of an image that already has EXIF): replaces the time drawn from seed + daysBack,
   * so a later change of the exifDaysBack setting does not move it.
   */
  takenAt?: Date
  /** IANA zone for wall-clock EXIF times. Default APP_TIMEZONE or VN. */
  timeZone?: string
  /** Embed a 160 px JPEG thumbnail in IFD1 like real phones (default true). */
  embedThumbnail?: boolean
}

export type ExifSummary = {
  deviceLabel: string
  make: string
  model: string
  software?: string
  lensMake?: string
  lensModel?: string
  /** UTC ISO instant. */
  takenAt: string
  /** Wall clock as written: "YYYY:MM:DD HH:MM:SS". */
  takenAtLocal: string
  utcOffset: string
  exposureTime: string
  fNumber: number
  iso: number
  focalLength: number
  focalLength35: number
  width: number
  height: number
  embeddedThumbnail: boolean
}

export type RenderOptions = {
  logo?: LogoInput
  exif: ExifOptions
  jpgQuality?: number
}

export type RenderTimings = {
  /** Decode master + optional logo composite. */
  compose: number
  jpeg: number
  exif: number
  thumb: number
  verify: number
}

export type RenderResult = {
  jpg: { buffer: Buffer; fileName: string }
  thumb: { buffer: Buffer }
  exif: ExifSummary
  width: number
  height: number
  timingsMs: RenderTimings
}

export type ProcessInput = {
  raw: Buffer
  provider: ImageProvider
  watermarkRemoval: boolean
  /** Remove invisible watermarks (SynthID) via diffusion regeneration (research). */
  synthidRemoval: boolean
  /** time the SynthID step may take, queue wait included (default: synthid-removal DEFAULT_BUDGET_MS) */
  synthidBudgetMs?: number
  logo?: { png: Buffer; placement: LogoPlacement }
  exif: ExifOptions
  jpgQuality?: number
}

export type ProcessResult = {
  master: { buffer: Buffer; width: number; height: number }
  jpg: { buffer: Buffer; fileName: string }
  thumb: { buffer: Buffer }
  exif: ExifSummary
  watermark: {
    applied: boolean
    removed: boolean
    tier?: string
    reason?: string
  }
  synthid: {
    applied: boolean
    removed: boolean
    reason?: string
  }
  timingsMs: {
    watermark: number
    synthid: number
    master: number
    total: number
  } & RenderTimings
}

export const DEFAULT_JPG_QUALITY = 95
/** Generated images are at most ~4K; this only guards against bombs. */
const MAX_INPUT_PIXELS = 100_000_000

function elapsed(start: number): number {
  return Math.round(performance.now() - start)
}

/** Step 2: lossless master. sharp drops all metadata unless asked to keep it. */
export async function toMasterPng(
  source: Buffer
): Promise<{ buffer: Buffer; width: number; height: number }> {
  try {
    const { data, info } = await sharp(source, {
      limitInputPixels: MAX_INPUT_PIXELS,
    })
      .rotate()
      .toColorspace("srgb")
      .png({ compressionLevel: 9 })
      .toBuffer({ resolveWithObject: true })
    return { buffer: data, width: info.width, height: info.height }
  } catch (err) {
    const tooLarge = err instanceof Error && /pixel limit/i.test(err.message)
    throw new ImagePipelineError(
      tooLarge ? "too_large" : "decode_failed",
      tooLarge ? "image exceeds the pixel limit" : "cannot decode image",
      err
    )
  }
}

/** Step 3: master pixels (+ logo) as raw, the single source for every export. */
async function composePixels(
  master: Buffer,
  logo?: LogoInput
): Promise<RawImage> {
  const meta = await sharp(master).metadata()
  const width = meta.width ?? 0
  const height = meta.height ?? 0
  const overlay = logo ? await prepareLogoOverlay(logo, width, height) : null
  let img = sharp(master, { limitInputPixels: MAX_INPUT_PIXELS })
  if (overlay) {
    img = img.composite([
      {
        input: overlay.input,
        raw: overlay.raw,
        left: overlay.left,
        top: overlay.top,
        blend: "over",
      },
    ])
  }
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true })
  return {
    data,
    width: info.width,
    height: info.height,
    channels: info.channels as RawImage["channels"],
  }
}

/** Step 4: JPEG without metadata (alpha flattened on white). */
async function encodeJpeg(pixels: RawImage, quality: number): Promise<Buffer> {
  return sharp(pixels.data, {
    raw: {
      width: pixels.width,
      height: pixels.height,
      channels: pixels.channels,
    },
  })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality, mozjpeg: true, chromaSubsampling: "4:4:4" })
    .toBuffer()
}

type ChosenExif = {
  profile: DeviceProfile
  takenAt: Date
  utcOffsetMinutes: number
}

/** Pure: device from (seed, sequence), time from the batch seed. */
export function chooseExif(opts: ExifOptions): ChosenExif {
  const now = opts.now ?? new Date()
  const timeZone =
    opts.timeZone ?? process.env.APP_TIMEZONE ?? DEFAULT_EXIF_TIME_ZONE
  const utcOffsetMinutes = timeZoneOffsetMinutes(timeZone, now)
  const sequence = Math.max(0, Math.trunc(opts.sequence))
  const profile = pickPhoneProfileFrom(
    createRng(mixSeed(opts.seed, sequence, 0x0e1f)),
    opts.devices
  )
  const takenAt =
    opts.takenAt && !Number.isNaN(opts.takenAt.getTime())
      ? opts.takenAt
      : randomTakenAt(
          createRng(mixSeed(opts.seed, 0x7a6e)),
          Math.max(0, opts.daysBack),
          sequence,
          { now, utcOffsetMinutes }
        )
  return { profile, takenAt, utcOffsetMinutes }
}

/** "IMG_YYYYMMDD_HHMMSS.jpg" from the wall-clock DateTimeOriginal. */
export function cameraFileName(
  takenAt: Date,
  utcOffsetMinutes: number
): string {
  const local = exifDateString(takenAt, utcOffsetMinutes)
  const digits = local.replace(/[^0-9]/g, "")
  return `IMG_${digits.slice(0, 8)}_${digits.slice(8, 14)}.jpg`
}

function summarize(
  values: ExifValues,
  profile: DeviceProfile,
  utcOffsetMinutes: number,
  embeddedThumbnail: boolean
): ExifSummary {
  return {
    deviceLabel: profile.label,
    make: values.make,
    model: values.model,
    ...(values.software ? { software: values.software } : {}),
    ...(values.lensMake ? { lensMake: values.lensMake } : {}),
    ...(values.lensModel ? { lensModel: values.lensModel } : {}),
    takenAt: values.takenAt.toISOString(),
    takenAtLocal: exifDateString(values.takenAt, utcOffsetMinutes),
    utcOffset: exifOffsetString(utcOffsetMinutes),
    exposureTime: `${values.exposureTime[0]}/${values.exposureTime[1]}`,
    fNumber: values.fNumber[0] / values.fNumber[1],
    iso: values.iso,
    focalLength: values.focalLength[0] / values.focalLength[1],
    focalLength35: values.focalLength35,
    width: values.width,
    height: values.height,
    embeddedThumbnail,
  }
}

/**
 * Exports a JPG (+ thumbnail) from a master PNG. Used by the main pipeline and
 * later for re-exports (with / without logo) into output_versions.
 */
export async function renderFromMaster(
  master: Buffer,
  opts: RenderOptions
): Promise<RenderResult> {
  const quality = Math.min(
    100,
    Math.max(1, opts.jpgQuality ?? DEFAULT_JPG_QUALITY)
  )

  let t = performance.now()
  const pixels = await composePixels(master, opts.logo)
  const composeMs = elapsed(t)

  t = performance.now()
  const encoded = await encodeJpeg(pixels, quality)
  const jpegMs = elapsed(t)

  // EXIF is written AFTER the JPEG encode: writing before would be silently
  // dropped by the encoder.
  t = performance.now()
  const chosen = chooseExif(opts.exif)
  const embed = opts.exif.embedThumbnail ?? true
  const exifThumb = embed
    ? new Uint8Array(await renderExifThumb(pixels))
    : undefined
  const values: ExifValues = {
    ...exifValuesFor({
      profile: chosen.profile,
      width: pixels.width,
      height: pixels.height,
      takenAt: chosen.takenAt,
      thumbnail: exifThumb,
    }),
    utcOffsetMinutes: chosen.utcOffsetMinutes,
  }
  let written = writeImageExif(encoded, values)
  let embedded = Boolean(exifThumb)
  if (!written.applied && exifThumb) {
    written = writeImageExif(encoded, { ...values, thumbnail: undefined })
    embedded = false
  }
  if (!written.applied) {
    throw new ImagePipelineError(
      "exif_write_failed",
      written.reason ?? "cannot write EXIF"
    )
  }
  const jpg = Buffer.from(
    written.bytes.buffer,
    written.bytes.byteOffset,
    written.bytes.byteLength
  )
  const exifMs = elapsed(t)

  t = performance.now()
  const thumb = await renderWebpThumb(pixels)
  const thumbMs = elapsed(t)

  t = performance.now()
  await verifyOutput(jpg, { width: pixels.width, height: pixels.height })
  const verifyMs = elapsed(t)

  return {
    jpg: {
      buffer: jpg,
      fileName: cameraFileName(chosen.takenAt, chosen.utcOffsetMinutes),
    },
    thumb: { buffer: thumb },
    exif: summarize(values, chosen.profile, chosen.utcOffsetMinutes, embedded),
    width: pixels.width,
    height: pixels.height,
    timingsMs: {
      compose: composeMs,
      jpeg: jpegMs,
      exif: exifMs,
      thumb: thumbMs,
      verify: verifyMs,
    },
  }
}

export async function processGeneratedImage(
  input: ProcessInput
): Promise<ProcessResult> {
  const start = performance.now()

  // Step 1: watermark removal on the RAW bytes, before any decode/resize/
  // compression (reverse alpha blending needs the exact original pixels).
  let t = performance.now()
  let source = input.raw
  let watermark: ProcessResult["watermark"] = { applied: false, removed: false }
  if (input.provider === "gemini" && input.watermarkRemoval) {
    const [outcome] = await removeGeminiWatermarks([input.raw])
    if (outcome) {
      source = outcome.buffer
      watermark = {
        applied: true,
        removed: outcome.removed,
        ...(outcome.tier ? { tier: outcome.tier } : {}),
        ...(outcome.reason ? { reason: outcome.reason } : {}),
      }
    }
  }
  const watermarkMs = elapsed(t)

  t = performance.now()
  const master = await toMasterPng(source)
  const masterMs = elapsed(t)

  // Step 2: invisible watermark removal on the MASTER PNG (after visible
  // removal, before logo/JPEG). Diffusion regeneration modifies pixels, so
  // it runs on the lossless master. Fail-open: original master on any error.
  let synthid: ProcessResult["synthid"] = { applied: false, removed: false }
  let synthidMs = 0
  let finalMaster = master
  if (input.synthidRemoval) {
    t = performance.now()
    const outcome: SynthIdOutcome = await removeSynthId(master.buffer, {
      ...(input.synthidBudgetMs !== undefined
        ? { budgetMs: input.synthidBudgetMs }
        : {}),
    })
    let reason = outcome.reason
    if (outcome.removed) {
      // re-normalise what the gateway sent (real size, sRGB, no metadata); undecodable -> keep the original master
      try {
        finalMaster = await toMasterPng(outcome.buffer)
      } catch {
        reason = "gateway output cannot be decoded"
      }
    }
    synthidMs = elapsed(t)
    synthid =
      finalMaster !== master
        ? { applied: true, removed: true }
        : { applied: true, removed: false, ...(reason ? { reason } : {}) }
  }

  const rendered = await renderFromMaster(finalMaster.buffer, {
    logo: input.logo,
    exif: input.exif,
    jpgQuality: input.jpgQuality,
  })

  return {
    master: finalMaster,
    jpg: rendered.jpg,
    thumb: rendered.thumb,
    exif: rendered.exif,
    watermark,
    synthid,
    timingsMs: {
      watermark: watermarkMs,
      synthid: synthidMs,
      master: masterMs,
      ...rendered.timingsMs,
      total: elapsed(start),
    },
  }
}
