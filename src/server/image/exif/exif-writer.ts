// Ported from giapducthang/topskill src/lib/tools/exif-writer.ts@b958cc7 (pure: no DOM,
// no Node API). Project changes are marked "GEN-IMAGE:".

/**
 * GHI KHỐI EXIF VÀO ẢNH - chiều ngược lại của `strip-metadata.ts` (09/2026).
 *
 * Dùng cho công cụ nén ảnh công khai `/cong-cu/nen-anh`: người dùng chọn "thay
 * metadata giả", tool dựng một khối EXIF mô tả máy ảnh/điện thoại rồi chèn vào
 * file kết quả.
 *
 * VÌ SAO TỰ VIẾT: có `piexifjs` (MIT) làm sẵn, nhưng nó nhận dữ liệu dạng chuỗi
 * nhị phân kiểu cũ trong khi cả dây chuyền ở đây chạy `Uint8Array`. Thêm một
 * dependency chỉ để rồi phải bọc chuyển đổi hai đầu là không đáng - dự án đã tự
 * viết trình đọc ZIP, parser CSV và bộ quét thẻ HTML theo đúng nếp này.
 *
 * THỨ TỰ TRONG DÂY CHUYỀN LÀ BẤT BIẾN: hàm ở đây phải chạy SAU bước encode JPEG
 * (GEN-IMAGE: sharp `.jpeg()` trong `src/server/image/pipeline.ts`, thay cho
 * `canvas.toBlob` của topskill). Encode mã hóa lại pixel nên xóa sạch mọi metadata - ghi EXIF trước khi nén
 * là ghi xong rồi mất, mà ảnh vẫn ra bình thường nên không có gì báo lỗi. Cùng
 * họ với bất biến "gỡ watermark phải trước khi nén", có test so vị trí trong mã
 * nguồn khóa lại.
 *
 * PHẠM VI ĐỊNH DẠNG:
 *  - JPEG: đầy đủ (khối APP1 `Exif\0\0`) - đây là định dạng DUY NHẤT mà mọi nền
 *    tảng đều đọc EXIF, nên nó là đường chính.
 *  - PNG: chunk `eXIf` (chuẩn PNG từ 2017). Ghi đúng chuẩn nhưng phần lớn nơi
 *    hiển thị vẫn bỏ qua.
 *  - WebP: chunk `EXIF` trong container mở rộng VP8X. File WebP đơn giản phải
 *    được nâng lên VP8X trước, hàm này làm luôn.
 *  - AVIF/GIF: KHÔNG ghi được, trả nguyên bản kèm `applied: false`.
 *
 * File THUẦN: không đụng DOM, không đụng Node API, chạy được cả trong trình
 * duyệt lẫn trong test node.
 */

/* ------------------------------------------------------------------ *
 * Kiểu dữ liệu
 * ------------------------------------------------------------------ */

/** Phân số của TIFF: [tử, mẫu]. Mẫu KHÔNG được bằng 0. */
export type Rational = readonly [number, number]

/**
 * Giá trị EXIF sẽ ghi ra. Đây là dạng ĐÃ CHỐT - mọi việc chọn ngẫu nhiên và
 * kiểm tra hợp lệ (ống kính đúng ngàm, tiêu cự nằm trong dải...) nằm ở
 * `camera-profiles.ts`, không nằm ở đây.
 */
export type ExifValues = {
  /** Hãng, đúng chính tả từng hãng ghi ra file thật: "Canon", "NIKON CORPORATION", "samsung"... */
  make: string
  /** Tên máy: "Canon EOS R6m2", "iPhone 15 Pro", "SM-S928B"... */
  model: string
  /** Phần mềm/phiên bản hệ điều hành. Rỗng thì bỏ hẳn trường. */
  software?: string
  lensMake?: string
  lensModel?: string
  /** Thời điểm chụp. Ghi vào cả DateTime, DateTimeOriginal và DateTimeDigitized. */
  takenAt: Date
  /**
   * GEN-IMAGE: độ lệch múi giờ (phút, VN = 420). Có thì ngày giờ ghi theo giờ
   * địa phương của múi đó (không phụ thuộc TZ của tiến trình) và ghi thêm
   * OffsetTime / OffsetTimeOriginal / OffsetTimeDigitized như điện thoại thật.
   * Bỏ trống: giữ hành vi topskill (giờ địa phương của tiến trình, không ghi offset).
   */
  utcOffsetMinutes?: number
  /** Tốc độ màn trập, ví dụ 1/250 giây là [1, 250]. */
  exposureTime: Rational
  /** Khẩu độ, ví dụ f/2.8 là [28, 10]. */
  fNumber: Rational
  iso: number
  /** Tiêu cự thật của ống, ví dụ 35mm là [35, 1]. */
  focalLength: Rational
  /** Tiêu cự quy đổi về full-frame (số nguyên mm). */
  focalLength35: number
  /** Kích thước THẬT của ảnh sau xử lý - không bao giờ bịa số này. */
  width: number
  height: number
  /** Ảnh JPEG thu nhỏ nhúng ở IFD1. Máy ảnh thật luôn có; thiếu là dấu hiệu rõ nhất. */
  thumbnail?: Uint8Array
}

export type ExifTargetFormat = "jpeg" | "png" | "webp" | "other"

export type WriteExifResult = {
  /** Byte kết quả. Bằng CHÍNH mảng đầu vào khi không ghi được. */
  bytes: Uint8Array
  format: ExifTargetFormat
  /** Có ghi được EXIF vào không. */
  applied: boolean
  /** Lý do không ghi được, để hiện lên giao diện. */
  reason?: string
}

/* ------------------------------------------------------------------ *
 * Hằng số TIFF/EXIF
 * ------------------------------------------------------------------ */

const TYPE_BYTE = 1
const TYPE_ASCII = 2
const TYPE_SHORT = 3
const TYPE_LONG = 4
const TYPE_RATIONAL = 5
const TYPE_UNDEFINED = 7
const TYPE_SRATIONAL = 10

/** Số byte của một giá trị theo kiểu TIFF. */
const TYPE_SIZE: Record<number, number> = {
  [TYPE_BYTE]: 1,
  [TYPE_ASCII]: 1,
  [TYPE_SHORT]: 2,
  [TYPE_LONG]: 4,
  [TYPE_RATIONAL]: 8,
  [TYPE_UNDEFINED]: 1,
  [TYPE_SRATIONAL]: 8,
}

// IFD0 (mô tả ảnh chính)
const TAG_MAKE = 0x010f
const TAG_MODEL = 0x0110
const TAG_ORIENTATION = 0x0112
const TAG_X_RESOLUTION = 0x011a
const TAG_Y_RESOLUTION = 0x011b
const TAG_RESOLUTION_UNIT = 0x0128
const TAG_SOFTWARE = 0x0131
const TAG_DATETIME = 0x0132
const TAG_YCBCR_POSITIONING = 0x0213
const TAG_EXIF_IFD_POINTER = 0x8769

// IFD1 (ảnh thu nhỏ)
const TAG_COMPRESSION = 0x0103
const TAG_THUMB_OFFSET = 0x0201
const TAG_THUMB_LENGTH = 0x0202

// Exif IFD
const TAG_EXPOSURE_TIME = 0x829a
const TAG_F_NUMBER = 0x829d
const TAG_EXPOSURE_PROGRAM = 0x8822
const TAG_ISO = 0x8827
const TAG_EXIF_VERSION = 0x9000
const TAG_DATETIME_ORIGINAL = 0x9003
const TAG_DATETIME_DIGITIZED = 0x9004
// GEN-IMAGE: Exif 2.31 offset tags (iPhone / Samsung ghi các trường này).
const TAG_OFFSET_TIME = 0x9010
const TAG_OFFSET_TIME_ORIGINAL = 0x9011
const TAG_OFFSET_TIME_DIGITIZED = 0x9012
const TAG_SHUTTER_SPEED_VALUE = 0x9201
const TAG_APERTURE_VALUE = 0x9202
const TAG_EXPOSURE_BIAS = 0x9204
const TAG_METERING_MODE = 0x9207
const TAG_FLASH = 0x9209
const TAG_FOCAL_LENGTH = 0x920a
const TAG_COLOR_SPACE = 0xa001
const TAG_PIXEL_X_DIMENSION = 0xa002
const TAG_PIXEL_Y_DIMENSION = 0xa003
const TAG_EXPOSURE_MODE = 0xa402
const TAG_WHITE_BALANCE = 0xa403
const TAG_FOCAL_LENGTH_35MM = 0xa405
const TAG_SCENE_CAPTURE_TYPE = 0xa406
const TAG_LENS_MAKE = 0xa433
const TAG_LENS_MODEL = 0xa434

/** Cỡ một IFD: số mục (2) + các mục (12 mỗi mục) + con trỏ IFD kế (4). */
function ifdSize(entryCount: number): number {
  return 2 + entryCount * 12 + 4
}

/* ------------------------------------------------------------------ *
 * Dựng khối TIFF
 * ------------------------------------------------------------------ */

type Entry = {
  tag: number
  type: number
  count: number
  /** Byte của GIÁ TRỊ, đã mã hóa little-endian. <= 4 byte thì nằm ngay trong mục. */
  data: Uint8Array
}

function asciiEntry(tag: number, value: string): Entry {
  // ASCII của EXIF phải kết thúc bằng NUL, và `count` tính cả byte NUL đó.
  // Ký tự ngoài ASCII bị thay bằng "?" - trường này theo chuẩn là 7-bit, nhét
  // UTF-8 vào là một số trình đọc hiện ra ký tự rác.
  const clean = value.replace(/[^\x20-\x7e]/g, "?")
  const bytes = new Uint8Array(clean.length + 1)
  for (let i = 0; i < clean.length; i++) bytes[i] = clean.charCodeAt(i)
  bytes[clean.length] = 0
  return { tag, type: TYPE_ASCII, count: bytes.length, data: bytes }
}

function shortEntry(tag: number, value: number): Entry {
  const data = new Uint8Array(2)
  new DataView(data.buffer).setUint16(0, value, true)
  return { tag, type: TYPE_SHORT, count: 1, data }
}

function longEntry(tag: number, value: number): Entry {
  const data = new Uint8Array(4)
  new DataView(data.buffer).setUint32(0, value, true)
  return { tag, type: TYPE_LONG, count: 1, data }
}

function rationalEntry(tag: number, [num, den]: Rational): Entry {
  const data = new Uint8Array(8)
  const view = new DataView(data.buffer)
  view.setUint32(0, Math.max(0, Math.round(num)), true)
  view.setUint32(4, Math.max(1, Math.round(den)), true)
  return { tag, type: TYPE_RATIONAL, count: 1, data }
}

function srationalEntry(tag: number, [num, den]: Rational): Entry {
  const data = new Uint8Array(8)
  const view = new DataView(data.buffer)
  view.setInt32(0, Math.round(num), true)
  view.setInt32(4, Math.max(1, Math.round(den)), true)
  return { tag, type: TYPE_SRATIONAL, count: 1, data }
}

function undefinedEntry(tag: number, value: string): Entry {
  const bytes = new Uint8Array(value.length)
  for (let i = 0; i < value.length; i++) bytes[i] = value.charCodeAt(i)
  return { tag, type: TYPE_UNDEFINED, count: bytes.length, data: bytes }
}

/** Giá trị dài hơn 4 byte phải nằm ở vùng dữ liệu, trong mục chỉ ghi offset. */
function needsDataArea(entry: Entry): boolean {
  return entry.count * (TYPE_SIZE[entry.type] ?? 1) > 4
}

/** Vùng dữ liệu của TIFF phải bắt đầu ở offset CHẴN - đệm cho đủ. */
function padToEven(length: number): number {
  return length % 2 === 0 ? length : length + 1
}

/** Tổng cỡ vùng dữ liệu của một IFD (chỉ tính mục có giá trị dài). */
function dataAreaSize(entries: readonly Entry[]): number {
  let total = 0
  for (const e of entries) {
    if (needsDataArea(e)) total += padToEven(e.data.length)
  }
  return total
}

/**
 * Ghi một IFD vào `out` tại `ifdAt`, vùng dữ liệu tại `dataAt`.
 * `nextIfd` là offset của IFD kế tiếp (0 = hết).
 *
 * MỤC PHẢI SẮP THEO TAG TĂNG DẦN - chuẩn TIFF bắt buộc, và exiftool cùng nhiều
 * trình đọc khác sẽ báo lỗi cấu trúc nếu không.
 */
function writeIfd(
  out: Uint8Array,
  view: DataView,
  entries: readonly Entry[],
  ifdAt: number,
  dataAt: number,
  nextIfd: number
): void {
  const sorted = [...entries].sort((a, b) => a.tag - b.tag)
  view.setUint16(ifdAt, sorted.length, true)
  let at = ifdAt + 2
  let dataCursor = dataAt
  for (const e of sorted) {
    view.setUint16(at, e.tag, true)
    view.setUint16(at + 2, e.type, true)
    view.setUint32(at + 4, e.count, true)
    if (needsDataArea(e)) {
      view.setUint32(at + 8, dataCursor, true)
      out.set(e.data, dataCursor)
      dataCursor += padToEven(e.data.length)
    } else {
      // Giá trị ngắn nằm luôn trong 4 byte của mục, căn TRÁI (phần thừa để 0).
      out.set(e.data.subarray(0, 4), at + 8)
    }
    at += 12
  }
  view.setUint32(at, nextIfd, true)
}

/**
 * "YYYY:MM:DD HH:MM:SS" - đúng khuôn EXIF. Không có offset thì dùng GIỜ ĐỊA
 * PHƯƠNG của tiến trình (topskill); có offset thì dùng giờ của múi đó
 * (GEN-IMAGE).
 */
export function exifDateString(d: Date, utcOffsetMinutes?: number): string {
  const p = (n: number) => String(n).padStart(2, "0")
  if (utcOffsetMinutes !== undefined) {
    const w = new Date(d.getTime() + utcOffsetMinutes * 60_000)
    return (
      `${w.getUTCFullYear()}:${p(w.getUTCMonth() + 1)}:${p(w.getUTCDate())} ` +
      `${p(w.getUTCHours())}:${p(w.getUTCMinutes())}:${p(w.getUTCSeconds())}`
    )
  }
  return (
    `${d.getFullYear()}:${p(d.getMonth() + 1)}:${p(d.getDate())} ` +
    `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
  )
}

/** GEN-IMAGE: "+07:00" - khuôn của OffsetTime* trong Exif 2.31. */
export function exifOffsetString(utcOffsetMinutes: number): string {
  const sign = utcOffsetMinutes < 0 ? "-" : "+"
  const abs = Math.abs(Math.round(utcOffsetMinutes))
  const p = (n: number) => String(n).padStart(2, "0")
  return `${sign}${p(Math.floor(abs / 60))}:${p(abs % 60)}`
}

/**
 * APEX: tốc độ màn trập = -log2(thời gian phơi sáng).
 * Máy ảnh thật luôn ghi trường này; thiếu nó là một điểm lệch dễ thấy.
 */
function shutterApex([num, den]: Rational): Rational {
  const seconds = num / Math.max(1, den)
  if (seconds <= 0) return [0, 1]
  return [Math.round(-Math.log2(seconds) * 1000), 1000]
}

/** APEX: khẩu độ = 2 * log2(f-number). */
function apertureApex([num, den]: Rational): Rational {
  const f = num / Math.max(1, den)
  if (f <= 0) return [0, 1]
  return [Math.round(2 * Math.log2(f) * 1000), 1000]
}

/**
 * Dựng khối TIFF/EXIF hoàn chỉnh (chưa có tiền tố "Exif\0\0" của JPEG).
 *
 * Bố cục: header (8) → IFD0 → dữ liệu IFD0 → Exif IFD → dữ liệu Exif IFD
 *         → [IFD1 → dữ liệu IFD1 → byte ảnh thu nhỏ]
 *
 * Tính offset được trong MỘT lượt vì hai con trỏ duy nhất cần vá
 * (ExifIFDPointer và JPEGInterchangeFormat) đều là LONG 4 byte nằm ngay trong
 * mục, nên chúng không làm đổi cỡ của bất cứ thứ gì.
 */
export function buildExifBlock(v: ExifValues): Uint8Array {
  const date = exifDateString(v.takenAt, v.utcOffsetMinutes)

  const ifd0: Entry[] = [
    asciiEntry(TAG_MAKE, v.make),
    asciiEntry(TAG_MODEL, v.model),
    // Ảnh đã được xoay đúng chiều từ lúc giải mã (GEN-IMAGE: sharp `.rotate()`)
    // nên hướng LUÔN là 1. Ghi số khác là bảo trình xem xoay thêm một lần nữa.
    shortEntry(TAG_ORIENTATION, 1),
    rationalEntry(TAG_X_RESOLUTION, [72, 1]),
    rationalEntry(TAG_Y_RESOLUTION, [72, 1]),
    shortEntry(TAG_RESOLUTION_UNIT, 2),
    asciiEntry(TAG_DATETIME, date),
    shortEntry(TAG_YCBCR_POSITIONING, 1),
    longEntry(TAG_EXIF_IFD_POINTER, 0), // vá sau khi biết offset
  ]
  if (v.software) ifd0.push(asciiEntry(TAG_SOFTWARE, v.software))

  const exif: Entry[] = [
    rationalEntry(TAG_EXPOSURE_TIME, v.exposureTime),
    rationalEntry(TAG_F_NUMBER, v.fNumber),
    shortEntry(TAG_EXPOSURE_PROGRAM, 3), // ưu tiên khẩu độ - hay gặp nhất
    shortEntry(TAG_ISO, Math.max(1, Math.round(v.iso))),
    undefinedEntry(TAG_EXIF_VERSION, "0231"),
    asciiEntry(TAG_DATETIME_ORIGINAL, date),
    asciiEntry(TAG_DATETIME_DIGITIZED, date),
    srationalEntry(TAG_SHUTTER_SPEED_VALUE, shutterApex(v.exposureTime)),
    rationalEntry(TAG_APERTURE_VALUE, apertureApex(v.fNumber)),
    srationalEntry(TAG_EXPOSURE_BIAS, [0, 1]),
    shortEntry(TAG_METERING_MODE, 5), // đo sáng ma trận
    shortEntry(TAG_FLASH, 16), // không dùng đèn
    rationalEntry(TAG_FOCAL_LENGTH, v.focalLength),
    shortEntry(TAG_COLOR_SPACE, 1), // sRGB
    longEntry(TAG_PIXEL_X_DIMENSION, v.width),
    longEntry(TAG_PIXEL_Y_DIMENSION, v.height),
    shortEntry(TAG_EXPOSURE_MODE, 0),
    shortEntry(TAG_WHITE_BALANCE, 0),
    shortEntry(TAG_FOCAL_LENGTH_35MM, Math.max(1, Math.round(v.focalLength35))),
    shortEntry(TAG_SCENE_CAPTURE_TYPE, 0),
  ]
  if (v.utcOffsetMinutes !== undefined) {
    const offset = exifOffsetString(v.utcOffsetMinutes)
    exif.push(asciiEntry(TAG_OFFSET_TIME, offset))
    exif.push(asciiEntry(TAG_OFFSET_TIME_ORIGINAL, offset))
    exif.push(asciiEntry(TAG_OFFSET_TIME_DIGITIZED, offset))
  }
  if (v.lensMake) exif.push(asciiEntry(TAG_LENS_MAKE, v.lensMake))
  if (v.lensModel) exif.push(asciiEntry(TAG_LENS_MODEL, v.lensModel))

  const thumb = v.thumbnail && v.thumbnail.length > 0 ? v.thumbnail : null
  const ifd1: Entry[] = thumb
    ? [
        shortEntry(TAG_COMPRESSION, 6), // 6 = JPEG
        rationalEntry(TAG_X_RESOLUTION, [72, 1]),
        rationalEntry(TAG_Y_RESOLUTION, [72, 1]),
        shortEntry(TAG_RESOLUTION_UNIT, 2),
        longEntry(TAG_THUMB_OFFSET, 0), // vá sau
        longEntry(TAG_THUMB_LENGTH, thumb.length),
      ]
    : []

  // --- Tính offset (mọi offset tính từ đầu khối TIFF) ---
  const ifd0At = 8
  const ifd0DataAt = ifd0At + ifdSize(ifd0.length)
  const exifAt = ifd0DataAt + dataAreaSize(ifd0)
  const exifDataAt = exifAt + ifdSize(exif.length)
  const afterExif = exifDataAt + dataAreaSize(exif)

  const ifd1At = thumb ? afterExif : 0
  const ifd1DataAt = thumb ? ifd1At + ifdSize(ifd1.length) : 0
  const thumbAt = thumb ? ifd1DataAt + dataAreaSize(ifd1) : 0
  const total = thumb ? thumbAt + thumb.length : afterExif

  // --- Vá hai con trỏ ---
  const exifPointer = ifd0.find((e) => e.tag === TAG_EXIF_IFD_POINTER)
  if (exifPointer)
    new DataView(exifPointer.data.buffer).setUint32(0, exifAt, true)
  if (thumb) {
    const thumbPointer = ifd1.find((e) => e.tag === TAG_THUMB_OFFSET)
    if (thumbPointer)
      new DataView(thumbPointer.data.buffer).setUint32(0, thumbAt, true)
  }

  // --- Ghi ---
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)
  out[0] = 0x49 // "II" = little endian
  out[1] = 0x49
  view.setUint16(2, 42, true)
  view.setUint32(4, ifd0At, true)

  writeIfd(out, view, ifd0, ifd0At, ifd0DataAt, ifd1At)
  writeIfd(out, view, exif, exifAt, exifDataAt, 0)
  if (thumb) {
    writeIfd(out, view, ifd1, ifd1At, ifd1DataAt, 0)
    out.set(thumb, thumbAt)
  }
  return out
}

/* ------------------------------------------------------------------ *
 * Chèn vào từng định dạng
 * ------------------------------------------------------------------ */

function byteAt(bytes: Uint8Array, index: number): number {
  return bytes[index] ?? 0
}

function isJpeg(b: Uint8Array): boolean {
  return (
    b.length >= 3 &&
    byteAt(b, 0) === 0xff &&
    byteAt(b, 1) === 0xd8 &&
    byteAt(b, 2) === 0xff
  )
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const

function isPng(b: Uint8Array): boolean {
  return b.length >= 8 && PNG_SIGNATURE.every((v, i) => byteAt(b, i) === v)
}

function fourCC(b: Uint8Array, at: number): string {
  return String.fromCharCode(
    byteAt(b, at),
    byteAt(b, at + 1),
    byteAt(b, at + 2),
    byteAt(b, at + 3)
  )
}

function isWebp(b: Uint8Array): boolean {
  return b.length >= 12 && fourCC(b, 0) === "RIFF" && fourCC(b, 8) === "WEBP"
}

export function detectExifTargetFormat(bytes: Uint8Array): ExifTargetFormat {
  if (isJpeg(bytes)) return "jpeg"
  if (isPng(bytes)) return "png"
  if (isWebp(bytes)) return "webp"
  return "other"
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0
  for (const p of parts) total += p.length
  const out = new Uint8Array(total)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** Trần của một khối JPEG: 2 byte độ dài, tính cả chính 2 byte đó. */
const JPEG_SEGMENT_MAX = 0xffff

/**
 * Chèn EXIF vào JPEG.
 *
 * Đặt khối APP1 ngay sau SOI, hoặc ngay sau APP0/JFIF nếu file có - đó là thứ
 * tự các máy ảnh thật ghi ra. Mọi khối APP1 mang chữ ký "Exif\0\0" sẵn có sẽ bị
 * bỏ đi trước, nếu không file sẽ có hai khối EXIF và trình đọc lấy khối nào là
 * tùy nơi.
 */
function insertExifIntoJpeg(
  bytes: Uint8Array,
  tiff: Uint8Array
): WriteExifResult {
  const payloadLength = 2 + 6 + tiff.length // độ dài(2) + "Exif\0\0"(6) + TIFF
  if (payloadLength > JPEG_SEGMENT_MAX) {
    return {
      bytes,
      format: "jpeg",
      applied: false,
      reason: "Khối EXIF vượt quá 64KB - thử bỏ ảnh thu nhỏ nhúng kèm.",
    }
  }

  const app1 = new Uint8Array(2 + payloadLength)
  app1[0] = 0xff
  app1[1] = 0xe1
  app1[2] = (payloadLength >> 8) & 0xff
  app1[3] = payloadLength & 0xff
  app1.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 4) // "Exif\0\0"
  app1.set(tiff, 10)

  // Quét các khối đầu file: tìm chỗ chèn + gom khối EXIF cũ để bỏ đi.
  let insertAt = 2 // ngay sau SOI
  const drop: Array<[number, number]> = []
  let i = 2
  while (i + 3 < bytes.length) {
    if (byteAt(bytes, i) !== 0xff) break
    let m = i + 1
    while (m < bytes.length && byteAt(bytes, m) === 0xff) m++
    if (m >= bytes.length) break
    const marker = byteAt(bytes, m)
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      i = m + 1
      continue
    }
    if (m + 2 >= bytes.length) break
    const length = (byteAt(bytes, m + 1) << 8) | byteAt(bytes, m + 2)
    if (length < 2) break
    const end = m + 1 + length
    if (end > bytes.length) break
    if (marker === 0xda) break // SOS - hết phần khối

    // APP0/JFIF: chèn EXIF vào NGAY SAU nó.
    if (marker === 0xe0) insertAt = Math.max(insertAt, end)
    // APP1 mang chữ ký Exif: bỏ đi.
    if (marker === 0xe1 && fourCC(bytes, m + 3) === "Exif")
      drop.push([m - 1, end])
    i = end
  }

  const parts: Uint8Array[] = []
  let cursor = 0
  const cuts = [...drop].sort((a, b) => a[0] - b[0])
  // Chèn khối mới đúng vị trí `insertAt`, đồng thời cắt bỏ các khối EXIF cũ.
  let inserted = false
  const pushUpTo = (to: number) => {
    if (to > cursor) parts.push(bytes.subarray(cursor, to))
    cursor = Math.max(cursor, to)
  }
  for (const [start, end] of cuts) {
    if (!inserted && insertAt <= start) {
      pushUpTo(insertAt)
      parts.push(app1)
      inserted = true
    }
    pushUpTo(start)
    cursor = end
  }
  if (!inserted) {
    pushUpTo(insertAt)
    parts.push(app1)
  }
  parts.push(bytes.subarray(cursor))

  return { bytes: concat(parts), format: "jpeg", applied: true }
}

/* --- PNG ---------------------------------------------------------- */

let crcTable: Uint32Array | null = null

function crc32(data: Uint8Array): number {
  if (!crcTable) {
    const table = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c >>> 0
    }
    crcTable = table
  }
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) {
    c = (crcTable[(c ^ byteAt(data, i)) & 0xff] ?? 0) ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length, false)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  view.setUint32(
    8 + data.length,
    crc32(out.subarray(4, 8 + data.length)),
    false
  )
  return out
}

/**
 * Chèn chunk `eXIf` vào PNG, đặt ngay trước chunk IDAT đầu tiên (chuẩn PNG cho
 * phép eXIf nằm bất cứ đâu giữa IHDR và IEND; đặt trước dữ liệu ảnh là nơi các
 * trình ghi thật hay dùng). Chunk `eXIf` cũ nếu có sẽ bị thay.
 *
 * Dữ liệu của chunk là khối TIFF TRẦN - KHÔNG có tiền tố "Exif\0\0" như JPEG.
 */
function insertExifIntoPng(
  bytes: Uint8Array,
  tiff: Uint8Array
): WriteExifResult {
  const chunk = pngChunk("eXIf", tiff)
  const parts: Uint8Array[] = []
  let cursor = 0
  let i: number = PNG_SIGNATURE.length
  let inserted = false

  while (i + 12 <= bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + i, 8)
    const length = view.getUint32(0, false)
    const type = fourCC(bytes, i + 4)
    const end = i + 12 + length
    if (end > bytes.length) break

    if (!inserted && (type === "IDAT" || type === "IEND")) {
      parts.push(bytes.subarray(cursor, i), chunk)
      cursor = i
      inserted = true
    }
    if (type === "eXIf") {
      parts.push(bytes.subarray(cursor, i))
      cursor = end
    }
    i = end
    if (type === "IEND") break
  }

  if (!inserted) {
    return {
      bytes,
      format: "png",
      applied: false,
      reason: "Cấu trúc PNG không đọc được - không chèn EXIF.",
    }
  }
  parts.push(bytes.subarray(cursor))
  return { bytes: concat(parts), format: "png", applied: true }
}

/* --- WebP --------------------------------------------------------- */

/** Cờ trong khối VP8X báo file có kèm EXIF. */
const VP8X_FLAG_EXIF = 0x08

function riffChunk(type: string, data: Uint8Array): Uint8Array {
  const padded = data.length % 2 === 1 ? data.length + 1 : data.length
  const out = new Uint8Array(8 + padded)
  for (let i = 0; i < 4; i++) out[i] = type.charCodeAt(i)
  new DataView(out.buffer).setUint32(4, data.length, true)
  out.set(data, 8)
  return out
}

/**
 * Chèn chunk `EXIF` vào WebP.
 *
 * WebP "đơn giản" (chỉ có VP8 hoặc VP8L) KHÔNG có chỗ chứa metadata - phải nâng
 * lên container mở rộng bằng cách thêm khối VP8X đứng ĐẦU. Kích thước khung ghi
 * trong VP8X phải khớp ảnh thật; ở đây lấy từ `width`/`height` của chính giá trị
 * EXIF (là kích thước sau xử lý mà dây chuyền vừa vẽ ra) nên không phải giải mã
 * lại header VP8.
 *
 * Thứ tự khối theo chuẩn: VP8X → ICCP → ALPH/VP8/VP8L → EXIF → XMP.
 */
function insertExifIntoWebp(
  bytes: Uint8Array,
  tiff: Uint8Array,
  width: number,
  height: number
): WriteExifResult {
  if (width <= 0 || height <= 0 || width > 0x1000000 || height > 0x1000000) {
    return {
      bytes,
      format: "webp",
      applied: false,
      reason: "Không xác định được kích thước khung để dựng khối VP8X.",
    }
  }

  // Đọc các khối hiện có (bỏ EXIF cũ, tách riêng VP8X nếu đã có).
  const chunks: Array<{ type: string; body: Uint8Array }> = []
  let existingVp8x: Uint8Array | null = null
  let i = 12
  while (i + 8 <= bytes.length) {
    const type = fourCC(bytes, i)
    const size = new DataView(
      bytes.buffer,
      bytes.byteOffset + i + 4,
      4
    ).getUint32(0, true)
    const bodyEnd = i + 8 + size
    if (bodyEnd > bytes.length) break
    const body = bytes.subarray(i + 8, bodyEnd)
    if (type === "VP8X") existingVp8x = new Uint8Array(body)
    else if (type !== "EXIF") chunks.push({ type, body })
    i = bodyEnd + (size % 2) // khối được đệm cho chẵn
  }

  if (chunks.length === 0) {
    return {
      bytes,
      format: "webp",
      applied: false,
      reason: "Cấu trúc WebP không đọc được - không chèn EXIF.",
    }
  }

  const vp8x =
    existingVp8x && existingVp8x.length >= 10
      ? existingVp8x
      : new Uint8Array(10)
  if (!existingVp8x) {
    // Khối có ALPH hoặc VP8L đều có thể mang kênh trong suốt; bật cờ alpha cho
    // VP8L để trình đọc không bỏ mất nền trong.
    const hasAlpha = chunks.some((c) => c.type === "ALPH" || c.type === "VP8L")
    vp8x[0] = hasAlpha ? 0x10 : 0x00
    const w = width - 1
    const h = height - 1
    vp8x[4] = w & 0xff
    vp8x[5] = (w >> 8) & 0xff
    vp8x[6] = (w >> 16) & 0xff
    vp8x[7] = h & 0xff
    vp8x[8] = (h >> 8) & 0xff
    vp8x[9] = (h >> 16) & 0xff
  }
  vp8x[0] = (byteAt(vp8x, 0) | VP8X_FLAG_EXIF) & 0xff

  const ordered: Uint8Array[] = [riffChunk("VP8X", vp8x)]
  for (const c of chunks) ordered.push(riffChunk(c.type, c.body))
  ordered.push(riffChunk("EXIF", tiff))

  const payload = concat(ordered)
  const out = new Uint8Array(12 + payload.length)
  for (let k = 0; k < 4; k++) out[k] = "RIFF".charCodeAt(k)
  // Trường cỡ của RIFF đếm mọi byte SAU chính nó, tức gồm cả 4 byte "WEBP".
  new DataView(out.buffer).setUint32(4, 4 + payload.length, true)
  for (let k = 0; k < 4; k++) out[8 + k] = "WEBP".charCodeAt(k)
  out.set(payload, 12)
  return { bytes: out, format: "webp", applied: true }
}

/* ------------------------------------------------------------------ *
 * Cửa vào
 * ------------------------------------------------------------------ */

/**
 * Ghi EXIF vào ảnh. Nhận dạng định dạng bằng CHỮ KÝ FILE, không tin phần mở
 * rộng hay MIME của client.
 *
 * KHÔNG BAO GIỜ ném lỗi: đây là bước tùy chọn cuối dây chuyền xử lý nhiều ảnh,
 * một file dị dạng không được phép làm hỏng cả lô. Hỏng thì trả nguyên bản kèm
 * lý do để giao diện nói ra.
 */
export function writeImageExif(
  bytes: Uint8Array,
  values: ExifValues
): WriteExifResult {
  const format = detectExifTargetFormat(bytes)
  try {
    const tiff = buildExifBlock(values)
    if (format === "jpeg") return insertExifIntoJpeg(bytes, tiff)
    if (format === "png") return insertExifIntoPng(bytes, tiff)
    if (format === "webp") {
      return insertExifIntoWebp(bytes, tiff, values.width, values.height)
    }
  } catch {
    return {
      bytes,
      format,
      applied: false,
      reason: "Không dựng được khối EXIF cho ảnh này.",
    }
  }
  return {
    bytes,
    format: "other",
    applied: false,
    reason:
      "Định dạng này không có chỗ chứa EXIF - chọn xuất JPEG để ghi được.",
  }
}

/* ------------------------------------------------------------------ *
 * GEN-IMAGE: danh sách tag bộ ghi này có thể ghi ra, cho `verify.ts` kiểm
 * "EXIF chỉ chứa đúng các trường ta ghi".
 * ------------------------------------------------------------------ */

export const EXIF_WRITABLE_TAGS = {
  ifd0: [
    TAG_MAKE,
    TAG_MODEL,
    TAG_ORIENTATION,
    TAG_X_RESOLUTION,
    TAG_Y_RESOLUTION,
    TAG_RESOLUTION_UNIT,
    TAG_SOFTWARE,
    TAG_DATETIME,
    TAG_YCBCR_POSITIONING,
    TAG_EXIF_IFD_POINTER,
  ],
  exif: [
    TAG_EXPOSURE_TIME,
    TAG_F_NUMBER,
    TAG_EXPOSURE_PROGRAM,
    TAG_ISO,
    TAG_EXIF_VERSION,
    TAG_DATETIME_ORIGINAL,
    TAG_DATETIME_DIGITIZED,
    TAG_OFFSET_TIME,
    TAG_OFFSET_TIME_ORIGINAL,
    TAG_OFFSET_TIME_DIGITIZED,
    TAG_SHUTTER_SPEED_VALUE,
    TAG_APERTURE_VALUE,
    TAG_EXPOSURE_BIAS,
    TAG_METERING_MODE,
    TAG_FLASH,
    TAG_FOCAL_LENGTH,
    TAG_COLOR_SPACE,
    TAG_PIXEL_X_DIMENSION,
    TAG_PIXEL_Y_DIMENSION,
    TAG_EXPOSURE_MODE,
    TAG_WHITE_BALANCE,
    TAG_FOCAL_LENGTH_35MM,
    TAG_SCENE_CAPTURE_TYPE,
    TAG_LENS_MAKE,
    TAG_LENS_MODEL,
  ],
  ifd1: [
    TAG_COMPRESSION,
    TAG_X_RESOLUTION,
    TAG_Y_RESOLUTION,
    TAG_RESOLUTION_UNIT,
    TAG_THUMB_OFFSET,
    TAG_THUMB_LENGTH,
  ],
} as const
