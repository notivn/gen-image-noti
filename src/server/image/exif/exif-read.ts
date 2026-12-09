// Minimal, pure readers used to VERIFY outputs: JPEG segment walker (headers
// only, stops at SOS) and a TIFF/EXIF IFD reader (IFD0, Exif IFD, IFD1).
// Deliberately independent from exif-writer.ts so a shared misunderstanding of
// the spec cannot make verification pass.

export type JpegSegment = {
  marker: number
  /** Offset of the 0xFF byte of the marker. */
  start: number
  /** Offset just past the segment. */
  end: number
  /** Offset of the payload (after the 2 length bytes). */
  payloadStart: number
}

export type JpegStructure = {
  segments: JpegSegment[]
  /** Offset of the SOS marker, -1 when not found. */
  sosAt: number
  /** True when the walk ended cleanly at SOS. */
  complete: boolean
}

function byteAt(b: Uint8Array, i: number): number {
  return b[i] ?? 0
}

export function isJpeg(b: Uint8Array): boolean {
  return (
    b.length >= 3 &&
    byteAt(b, 0) === 0xff &&
    byteAt(b, 1) === 0xd8 &&
    byteAt(b, 2) === 0xff
  )
}

/** Walks JPEG marker segments from SOI up to (and including) SOS. */
export function readJpegStructure(b: Uint8Array): JpegStructure {
  const segments: JpegSegment[] = []
  if (!isJpeg(b)) return { segments, sosAt: -1, complete: false }
  let i = 2
  while (i + 3 < b.length) {
    if (byteAt(b, i) !== 0xff) break
    let m = i + 1
    while (m < b.length && byteAt(b, m) === 0xff) m++
    if (m >= b.length) break
    const marker = byteAt(b, m)
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      i = m + 1
      continue
    }
    if (m + 2 >= b.length) break
    const length = (byteAt(b, m + 1) << 8) | byteAt(b, m + 2)
    if (length < 2) break
    const end = m + 1 + length
    if (end > b.length) break
    segments.push({ marker, start: m - 1, end, payloadStart: m + 3 })
    if (marker === 0xda) return { segments, sosAt: m - 1, complete: true }
    i = end
  }
  return { segments, sosAt: -1, complete: false }
}

export function segmentPayload(b: Uint8Array, s: JpegSegment): Uint8Array {
  return b.subarray(s.payloadStart, s.end)
}

/** True for an APP1 segment whose payload starts with "Exif\0\0". */
export function isExifSegment(b: Uint8Array, s: JpegSegment): boolean {
  if (s.marker !== 0xe1) return false
  const p = segmentPayload(b, s)
  return (
    p.length >= 6 &&
    p[0] === 0x45 &&
    p[1] === 0x78 &&
    p[2] === 0x69 &&
    p[3] === 0x66 &&
    p[4] === 0 &&
    p[5] === 0
  )
}

export type TiffValue = number | number[] | string

export type TiffEntry = {
  tag: number
  type: number
  count: number
  value: TiffValue
  /** Offset (inside the TIFF block) of the value bytes. */
  valueAt: number
  /** Byte length of the value. */
  byteLength: number
}

export type TiffIfd = {
  entries: Map<number, TiffEntry>
  order: number[]
  next: number
}

export type ParsedExif = {
  littleEndian: boolean
  ifd0: TiffIfd
  exif: TiffIfd | null
  ifd1: TiffIfd | null
  /** [offset, length] of the embedded IFD1 JPEG thumbnail inside the TIFF. */
  thumbnail: [number, number] | null
}

const UNIT: Record<number, number> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  6: 1,
  7: 1,
  8: 2,
  9: 4,
  10: 8,
  11: 4,
  12: 8,
}

export class ExifParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ExifParseError"
  }
}

function readIfd(view: DataView, at: number, le: boolean): TiffIfd {
  if (at < 8 || at + 2 > view.byteLength) {
    throw new ExifParseError(`IFD offset ${at} out of range`)
  }
  const count = view.getUint16(at, le)
  if (at + 2 + count * 12 + 4 > view.byteLength) {
    throw new ExifParseError("IFD runs past the end of the block")
  }
  const entries = new Map<number, TiffEntry>()
  const order: number[] = []
  for (let i = 0; i < count; i++) {
    const e = at + 2 + i * 12
    const tag = view.getUint16(e, le)
    const type = view.getUint16(e + 2, le)
    const n = view.getUint32(e + 4, le)
    const byteLength = (UNIT[type] ?? 1) * n
    const valueAt = byteLength > 4 ? view.getUint32(e + 8, le) : e + 8
    if (valueAt + byteLength > view.byteLength) {
      throw new ExifParseError(`tag 0x${tag.toString(16)} points outside`)
    }
    let value: TiffValue
    if (type === 2 || type === 7) {
      let s = ""
      const len = type === 2 ? Math.max(0, n - 1) : n
      for (let k = 0; k < len; k++) {
        s += String.fromCharCode(view.getUint8(valueAt + k))
      }
      value = s
    } else if (type === 3) {
      value = view.getUint16(valueAt, le)
    } else if (type === 4) {
      value = view.getUint32(valueAt, le)
    } else if (type === 5) {
      value = [view.getUint32(valueAt, le), view.getUint32(valueAt + 4, le)]
    } else if (type === 10) {
      value = [view.getInt32(valueAt, le), view.getInt32(valueAt + 4, le)]
    } else {
      value = view.getUint8(valueAt)
    }
    entries.set(tag, { tag, type, count: n, value, valueAt, byteLength })
    order.push(tag)
  }
  return { entries, order, next: view.getUint32(at + 2 + count * 12, le) }
}

/** Parses a bare TIFF block (what follows "Exif\0\0" in APP1). Throws on junk. */
export function parseExifTiff(tiff: Uint8Array): ParsedExif {
  if (tiff.length < 8) throw new ExifParseError("TIFF block too short")
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength)
  const bom = String.fromCharCode(byteAt(tiff, 0), byteAt(tiff, 1))
  if (bom !== "II" && bom !== "MM") throw new ExifParseError("bad TIFF header")
  const le = bom === "II"
  if (view.getUint16(2, le) !== 42) throw new ExifParseError("bad TIFF magic")
  const ifd0 = readIfd(view, view.getUint32(4, le), le)
  const exifPtr = ifd0.entries.get(0x8769)?.value
  const exif = typeof exifPtr === "number" ? readIfd(view, exifPtr, le) : null
  const ifd1 = ifd0.next > 0 ? readIfd(view, ifd0.next, le) : null
  let thumbnail: [number, number] | null = null
  if (ifd1) {
    const at = ifd1.entries.get(0x0201)?.value
    const len = ifd1.entries.get(0x0202)?.value
    if (typeof at === "number" && typeof len === "number") {
      if (at + len > tiff.length) {
        throw new ExifParseError("thumbnail points outside")
      }
      thumbnail = [at, len]
    }
  }
  return { littleEndian: le, ifd0, exif, ifd1, thumbnail }
}

/** Finds the (single) EXIF APP1 in a JPEG and parses it. Null when absent. */
export function readJpegExif(
  jpeg: Uint8Array
): { parsed: ParsedExif; tiff: Uint8Array; segment: JpegSegment } | null {
  const { segments } = readJpegStructure(jpeg)
  const seg = segments.find((s) => isExifSegment(jpeg, s))
  if (!seg) return null
  const tiff = jpeg.subarray(seg.payloadStart + 6, seg.end)
  return { parsed: parseExifTiff(tiff), tiff, segment: seg }
}

/** Reads an ASCII tag from an IFD, or undefined. */
export function asciiTag(ifd: TiffIfd | null, tag: number): string | undefined {
  const v = ifd?.entries.get(tag)?.value
  return typeof v === "string" ? v : undefined
}
