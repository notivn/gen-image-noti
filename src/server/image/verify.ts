// Final gate of the pipeline: proves an exported JPG carries no leftover
// provider metadata and only the EXIF fields we wrote. Throws
// OutputVerificationError (typed `code`) on the first failure.
//
// Scope, stated honestly: this inspects METADATA segments only (APPn/COM and
// our EXIF block). Invisible pixel watermarks (SynthID) are optionally removed
// earlier in the pipeline via diffusion regeneration (raiw-gateway); this step
// cannot verify whether that worked.
import sharp, { type Metadata } from "sharp"

import {
  CAMERA_BODIES,
  CAMERA_LENSES,
  PHONE_DEVICES,
} from "./exif/camera-profiles"
import {
  isExifSegment,
  parseExifTiff,
  readJpegStructure,
  segmentPayload,
  type ParsedExif,
  type TiffIfd,
} from "./exif/exif-read"
import { EXIF_WRITABLE_TAGS } from "./exif/exif-writer"
import { OutputVerificationError } from "./errors"

export type VerifyReport = {
  width: number
  height: number
  hasExif: boolean
  exifTags: { ifd0: number[]; exif: number[]; ifd1: number[] }
  hasExifThumbnail: boolean
}

export type VerifyOptions = {
  /** Default true: our pipeline always writes EXIF. */
  requireExif?: boolean
}

/** Markers that may appear before SOS in a clean baseline/progressive JPEG. */
const STRUCTURAL_MARKERS = new Set([
  0xc0,
  0xc1,
  0xc2,
  0xc3,
  0xc5,
  0xc6,
  0xc7,
  0xc9,
  0xca,
  0xcb,
  0xcd,
  0xce,
  0xcf,
  0xc4, // DHT
  0xdb, // DQT
  0xdd, // DRI
  0xda, // SOS
])

/** Case-sensitive tokens (short ones, exact case as in the spec). */
const FORBIDDEN_EXACT = ["c2pa", "C2PA", "jumb", "jumd", "JUMB", "JUMD"]
/** Case-insensitive tokens. */
const FORBIDDEN_WORDS = [
  "openai",
  "google",
  "gemini",
  "synthid",
  "made with",
  "ai generated",
  "ai-generated",
  "chatgpt",
  "dall-e",
  "imagen",
  "contentcredentials",
  "content credentials",
  "trainedalgorithmicmedia",
]

/** Strings we legitimately write (device data). They are validated, then masked. */
const KNOWN_DEVICE_STRINGS: ReadonlySet<string> = new Set([
  ...CAMERA_BODIES.flatMap((b) => [b.make, b.model, ...(b.software ?? [])]),
  ...CAMERA_LENSES.flatMap((l) => [l.make, l.model]),
  ...PHONE_DEVICES.flatMap((p) => [
    p.make,
    p.model,
    ...(p.software ?? []),
    ...p.cameras.map((c) => `${p.model} ${c.label}`),
  ]),
])

const KNOWN_MAKES: ReadonlySet<string> = new Set([
  ...CAMERA_BODIES.map((b) => b.make),
  ...PHONE_DEVICES.map((p) => p.make),
])

const DATE_RE = /^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/
const OFFSET_RE = /^[+-]\d{2}:\d{2}$/

/** Tags whose ASCII value must be a known device string. */
const DEVICE_STRING_TAGS = new Set([0x010f, 0x0110, 0x0131, 0xa433, 0xa434])
const DATE_TAGS = new Set([0x0132, 0x9003, 0x9004])
const OFFSET_TAGS = new Set([0x9010, 0x9011, 0x9012])

function fail(code: OutputVerificationError["code"], message: string): never {
  throw new OutputVerificationError(code, message)
}

/** Returns the first forbidden token found in `bytes`, or null. */
export function findForbiddenToken(bytes: Uint8Array): string | null {
  const text = Buffer.from(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength
  ).toString("latin1")
  for (const token of FORBIDDEN_EXACT) {
    if (text.includes(token)) return token
  }
  const lower = text.toLowerCase()
  for (const token of FORBIDDEN_WORDS) {
    if (lower.includes(token)) return token
  }
  return null
}

function checkIfdTags(
  ifd: TiffIfd | null,
  allowed: readonly number[],
  name: string
): number[] {
  if (!ifd) return []
  const allow = new Set(allowed)
  for (const tag of ifd.order) {
    if (!allow.has(tag)) {
      fail(
        "exif_unexpected_tag",
        `${name} has unexpected tag 0x${tag.toString(16).padStart(4, "0")}`
      )
    }
  }
  return [...ifd.order]
}

/** Validates ASCII values and returns a copy of the TIFF with them masked. */
function maskKnownValues(tiff: Uint8Array, parsed: ParsedExif): Uint8Array {
  const masked = new Uint8Array(tiff)
  for (const ifd of [parsed.ifd0, parsed.exif, parsed.ifd1]) {
    if (!ifd) continue
    for (const entry of ifd.entries.values()) {
      if (entry.type !== 2 || typeof entry.value !== "string") continue
      const v = entry.value
      let ok = false
      if (DEVICE_STRING_TAGS.has(entry.tag)) ok = KNOWN_DEVICE_STRINGS.has(v)
      else if (DATE_TAGS.has(entry.tag)) ok = DATE_RE.test(v)
      else if (OFFSET_TAGS.has(entry.tag)) ok = OFFSET_RE.test(v)
      if (!ok) {
        fail(
          "exif_mismatch",
          `EXIF tag 0x${entry.tag.toString(16)} has an unexpected value`
        )
      }
      masked.fill(0, entry.valueAt, entry.valueAt + entry.byteLength)
    }
  }
  if (parsed.thumbnail) {
    const [at, len] = parsed.thumbnail
    masked.fill(0, at, at + len)
  }
  return masked
}

/** The IFD1 thumbnail must itself be a bare JPEG (only APP0/JFIF allowed). */
function checkEmbeddedThumbnail(thumb: Uint8Array): void {
  const structure = readJpegStructure(thumb)
  if (!structure.complete) fail("exif_invalid", "EXIF thumbnail is not a JPEG")
  for (const seg of structure.segments) {
    const payload = segmentPayload(thumb, seg)
    if (
      seg.marker === 0xe0 ||
      seg.marker === 0xfe ||
      (seg.marker > 0xe0 && seg.marker <= 0xef)
    ) {
      if (seg.marker !== 0xe0) {
        fail("unexpected_segment", "EXIF thumbnail carries metadata segments")
      }
      const token = findForbiddenToken(payload)
      if (token) fail("forbidden_marker", `EXIF thumbnail contains "${token}"`)
    }
  }
}

export async function verifyOutput(
  jpg: Buffer,
  master: Buffer | { width: number; height: number },
  options: VerifyOptions = {}
): Promise<VerifyReport> {
  const requireExif = options.requireExif ?? true

  let meta: Metadata
  try {
    meta = await sharp(jpg).metadata()
  } catch {
    fail("not_jpeg", "output cannot be decoded")
  }
  if (meta.format !== "jpeg") fail("not_jpeg", `output is ${meta.format}`)

  const expected = Buffer.isBuffer(master)
    ? await sharp(master).metadata()
    : master
  if (meta.width !== expected.width || meta.height !== expected.height) {
    fail(
      "dimensions_mismatch",
      `output ${meta.width}x${meta.height} != master ${expected.width}x${expected.height}`
    )
  }
  if (meta.xmp) fail("has_xmp", "output carries XMP")
  if (meta.iptc) fail("has_iptc", "output carries IPTC")
  if (meta.icc) fail("has_icc", "output carries an ICC profile")

  const structure = readJpegStructure(jpg)
  if (!structure.complete)
    fail("not_jpeg", "JPEG header walk did not reach SOS")

  let exifCount = 0
  let parsed: ParsedExif | null = null
  for (const seg of structure.segments) {
    const payload = segmentPayload(jpg, seg)
    if (STRUCTURAL_MARKERS.has(seg.marker)) continue
    if (seg.marker === 0xe0) {
      const isJfif =
        payload.length >= 5 &&
        Buffer.from(payload.subarray(0, 5)).toString("latin1") === "JFIF\0"
      if (!isJfif) fail("unexpected_segment", "APP0 is not JFIF")
      const token = findForbiddenToken(payload)
      if (token) fail("forbidden_marker", `APP0 contains "${token}"`)
      continue
    }
    if (isExifSegment(jpg, seg)) {
      exifCount++
      if (exifCount > 1) fail("unexpected_segment", "more than one EXIF block")
      const tiff = payload.subarray(6)
      try {
        parsed = parseExifTiff(tiff)
      } catch (err) {
        fail("exif_invalid", err instanceof Error ? err.message : String(err))
      }
      const masked = maskKnownValues(tiff, parsed)
      const token = findForbiddenToken(masked)
      if (token) fail("forbidden_marker", `EXIF block contains "${token}"`)
      if (parsed.thumbnail) {
        const [at, len] = parsed.thumbnail
        checkEmbeddedThumbnail(tiff.subarray(at, at + len))
      }
      continue
    }
    // Anything else (APP1 XMP, APP2 ICC/MPF, APP11 JUMBF/C2PA, APP13 IPTC,
    // COM, ...) is foreign metadata.
    const token = findForbiddenToken(payload)
    fail(
      token ? "forbidden_marker" : "unexpected_segment",
      `unexpected segment 0x${seg.marker.toString(16)}${token ? ` containing "${token}"` : ""}`
    )
  }

  if (!parsed) {
    if (requireExif) fail("exif_missing", "output has no EXIF block")
    return {
      width: meta.width ?? 0,
      height: meta.height ?? 0,
      hasExif: false,
      exifTags: { ifd0: [], exif: [], ifd1: [] },
      hasExifThumbnail: false,
    }
  }

  const exifTags = {
    ifd0: checkIfdTags(parsed.ifd0, EXIF_WRITABLE_TAGS.ifd0, "IFD0"),
    exif: checkIfdTags(parsed.exif, EXIF_WRITABLE_TAGS.exif, "Exif IFD"),
    ifd1: checkIfdTags(parsed.ifd1, EXIF_WRITABLE_TAGS.ifd1, "IFD1"),
  }
  const make = parsed.ifd0.entries.get(0x010f)?.value
  if (typeof make !== "string" || !KNOWN_MAKES.has(make)) {
    fail("exif_mismatch", "EXIF Make is not a known device make")
  }
  if (parsed.ifd0.entries.get(0x0112)?.value !== 1) {
    fail("exif_mismatch", "EXIF Orientation must be 1")
  }
  const px = parsed.exif?.entries.get(0xa002)?.value
  const py = parsed.exif?.entries.get(0xa003)?.value
  if (px !== meta.width || py !== meta.height) {
    fail("exif_mismatch", "EXIF pixel dimensions differ from the image")
  }

  return {
    width: meta.width,
    height: meta.height,
    hasExif: true,
    exifTags,
    hasExifThumbnail: parsed.thumbnail !== null,
  }
}
