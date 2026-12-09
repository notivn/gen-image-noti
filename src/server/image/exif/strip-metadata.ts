// Ported from giapducthang/topskill src/lib/tools/strip-metadata.ts@b958cc7 (pure: no DOM,
// no Node API). Project changes are marked "GEN-IMAGE:".

/**
 * CẮT METADATA KHỎI ẢNH MÀ KHÔNG GIẢI MÃ LẠI PIXEL (09/2026).
 *
 * Dùng cho công cụ nén ảnh công khai `/cong-cu/nen-anh`: khi người dùng CHỈ tick
 * "xóa metadata" mà không nén / không đổi định dạng thì phải trả về đúng ảnh cũ,
 * không mất một chút chất lượng nào. Vẽ lại qua canvas cũng xóa được metadata,
 * nhưng đó là một lần mã hóa lại (JPEG lossy sẽ mờ thêm) - không chấp nhận được
 * khi người dùng không hề yêu cầu nén.
 *
 * Cách làm: đọc CẤU TRÚC file rồi bỏ đúng những khối chứa metadata, phần còn lại
 * copy NGUYÊN BYTE.
 *  - JPEG: bỏ APP1..APP15 (EXIF, XMP, ICC, Photoshop...) + COM (chú thích). GIỮ
 *    APP0/JFIF vì đó là khối mô tả mật độ điểm ảnh, không phải dữ liệu riêng tư,
 *    và một số trình xem cũ đòi có nó. Gặp SOS (bắt đầu dữ liệu nén) thì dừng
 *    phân tích, copy toàn bộ phần còn lại - metadata không bao giờ nằm sau SOS.
 *  - PNG: bỏ chunk phụ `tEXt` / `iTXt` / `zTXt` / `eXIf` / `tIME`. Các chunk còn
 *    lại (IHDR, PLTE, IDAT, IEND, iCCP...) copy nguyên cả CRC nên không cần tính
 *    lại CRC - và cũng không thể làm hỏng CRC.
 *  - Định dạng khác (WebP/AVIF/GIF): trả NGUYÊN BẢN, không ném. Người dùng muốn
 *    sạch metadata ở các định dạng đó thì bật thêm nén (vẽ lại qua canvas đã tự
 *    bỏ hết metadata).
 *
 * File THUẦN (không đụng DOM, không đụng Node API) để chạy được cả trong trình
 * duyệt lẫn trong test node.
 */

export type ImageMetaFormat = "jpeg" | "png" | "other"

export type StripMetadataResult = {
  /** Byte kết quả. Bằng CHÍNH mảng đầu vào khi không có gì để cắt. */
  bytes: Uint8Array
  format: ImageMetaFormat
  /** Có cắt được khối nào không (false = ảnh vốn đã sạch, hoặc định dạng khác). */
  changed: boolean
  /** Số byte đã cắt bỏ. */
  removedBytes: number
  /** Tên các khối đã bỏ, để hiện lên giao diện (vd `["APP1", "COM"]`). */
  removed: string[]
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const

/** Chunk phụ của PNG mang metadata - bỏ được mà ảnh vẫn giải mã bình thường. */
const PNG_METADATA_CHUNKS = new Set(["tEXt", "iTXt", "zTXt", "eXIf", "tIME"])

/** Đọc 1 byte có kiểm biên (tsconfig bật `noUncheckedIndexedAccess`). */
function byteAt(bytes: Uint8Array, index: number): number {
  return bytes[index] ?? 0
}

/** Nhận dạng định dạng bằng CHỮ KÝ FILE, không tin phần mở rộng hay MIME của client. */
export function detectImageFormat(bytes: Uint8Array): ImageMetaFormat {
  if (
    bytes.length >= 3 &&
    byteAt(bytes, 0) === 0xff &&
    byteAt(bytes, 1) === 0xd8 &&
    byteAt(bytes, 2) === 0xff
  ) {
    return "jpeg"
  }
  if (
    bytes.length >= 8 &&
    PNG_SIGNATURE.every((b, i) => byteAt(bytes, i) === b)
  ) {
    return "png"
  }
  return "other"
}

/** Nối các đoạn `[start, end)` của mảng gốc thành một mảng mới. */
function joinRanges(
  bytes: Uint8Array,
  ranges: Array<[number, number]>
): Uint8Array {
  let total = 0
  for (const [start, end] of ranges) total += Math.max(0, end - start)
  const out = new Uint8Array(total)
  let at = 0
  for (const [start, end] of ranges) {
    if (end <= start) continue
    out.set(bytes.subarray(start, end), at)
    at += end - start
  }
  return out
}

/** Tên khối JPEG cho phần hiển thị. */
function jpegMarkerName(marker: number): string {
  if (marker === 0xfe) return "COM"
  return `APP${marker - 0xe0}`
}

function stripJpeg(bytes: Uint8Array): StripMetadataResult {
  const keep: Array<[number, number]> = []
  const removed: string[] = []
  // `cursor` là đầu đoạn đang được giữ; mọi thứ trước nó đã xử lý xong.
  let cursor = 0
  let i = 2 // bỏ qua SOI (FF D8)

  while (i < bytes.length) {
    if (byteAt(bytes, i) !== 0xff) break // cấu trúc lạ - giữ nguyên phần còn lại

    // Chuỗi 0xFF liên tiếp là byte đệm hợp lệ; marker là byte khác 0xFF cuối cùng.
    let m = i + 1
    while (m < bytes.length && byteAt(bytes, m) === 0xff) m++
    if (m >= bytes.length) break

    const marker = byteAt(bytes, m)

    // Marker đứng một mình, không có phần thân: TEM(01), RSTn(D0-D7), SOI(D8), EOI(D9).
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      i = m + 1
      continue
    }

    if (m + 2 >= bytes.length) break
    // Độ dài 2 byte big-endian, TÍNH CẢ 2 byte độ dài.
    const length = (byteAt(bytes, m + 1) << 8) | byteAt(bytes, m + 2)
    if (length < 2) break
    const segmentEnd = m + 1 + length
    if (segmentEnd > bytes.length) break

    // SOS = bắt đầu dữ liệu nén. Dừng phân tích, phần còn lại copy nguyên byte
    // (dữ liệu entropy có chứa 0xFF00 nên quét tiếp là tự chuốc lỗi).
    if (marker === 0xda) break

    const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe
    if (isMetadata) {
      // Giữ tới ngay trước byte 0xFF của chính marker này (các byte đệm dư vẫn hợp lệ).
      keep.push([cursor, m - 1])
      cursor = segmentEnd
      removed.push(jpegMarkerName(marker))
    }
    i = segmentEnd
  }

  keep.push([cursor, bytes.length])
  if (removed.length === 0) {
    return {
      bytes,
      format: "jpeg",
      changed: false,
      removedBytes: 0,
      removed: [],
    }
  }
  const out = joinRanges(bytes, keep)
  return {
    bytes: out,
    format: "jpeg",
    changed: true,
    removedBytes: bytes.length - out.length,
    removed,
  }
}

function readU32(bytes: Uint8Array, at: number): number {
  // Nhân thay vì dịch bit: `<<` của JS làm việc trên số 32 bit CÓ DẤU nên chunk
  // dài hơn 2GB (hoặc byte rác) sẽ ra số âm và vòng lặp chạy loạn.
  return (
    byteAt(bytes, at) * 0x1000000 +
    byteAt(bytes, at + 1) * 0x10000 +
    byteAt(bytes, at + 2) * 0x100 +
    byteAt(bytes, at + 3)
  )
}

function stripPng(bytes: Uint8Array): StripMetadataResult {
  const keep: Array<[number, number]> = []
  const removed: string[] = []
  let cursor = 0
  // Kiểu tường minh: `PNG_SIGNATURE` khai `as const` nên `.length` là hằng 8.
  let i: number = PNG_SIGNATURE.length

  while (i + 8 <= bytes.length) {
    const length = readU32(bytes, i)
    const type = String.fromCharCode(
      byteAt(bytes, i + 4),
      byteAt(bytes, i + 5),
      byteAt(bytes, i + 6),
      byteAt(bytes, i + 7)
    )
    // length(4) + type(4) + data + crc(4)
    const chunkEnd = i + 12 + length
    if (chunkEnd > bytes.length) break // file cụt - giữ nguyên phần còn lại

    if (PNG_METADATA_CHUNKS.has(type)) {
      keep.push([cursor, i])
      cursor = chunkEnd
      removed.push(type)
    }
    i = chunkEnd
    if (type === "IEND") break
  }

  keep.push([cursor, bytes.length])
  if (removed.length === 0) {
    return {
      bytes,
      format: "png",
      changed: false,
      removedBytes: 0,
      removed: [],
    }
  }
  const out = joinRanges(bytes, keep)
  return {
    bytes: out,
    format: "png",
    changed: true,
    removedBytes: bytes.length - out.length,
    removed,
  }
}

/**
 * Cắt metadata khỏi ảnh JPEG/PNG. Định dạng khác trả nguyên bản (không ném).
 *
 * KHÔNG BAO GIỜ ném lỗi: đây là một bước tùy chọn trong dây chuyền xử lý nhiều
 * ảnh, một file dị dạng không được phép làm hỏng cả lô.
 */
export function stripImageMetadata(bytes: Uint8Array): StripMetadataResult {
  const format = detectImageFormat(bytes)
  try {
    if (format === "jpeg") return stripJpeg(bytes)
    if (format === "png") return stripPng(bytes)
  } catch {
    // Cấu trúc file lạ tới mức làm vỡ bộ phân tích -> trả nguyên bản, không mất ảnh.
    return { bytes, format, changed: false, removedBytes: 0, removed: [] }
  }
  return {
    bytes,
    format: "other",
    changed: false,
    removedBytes: 0,
    removed: [],
  }
}
