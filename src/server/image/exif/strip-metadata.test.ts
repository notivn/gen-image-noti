// Ported from giapducthang/topskill test/library/image-tool.test.ts@b958cc7
// (sections 1-1c: real tests of the metadata stripper on hand-built JPEG/PNG).

import { describe, it, expect } from "vitest"
import { detectImageFormat, stripImageMetadata } from "./strip-metadata"

/**
 * Test THẬT bộ cắt metadata (`strip-metadata.ts`) - dựng JPEG / PNG tối giản
 * bằng byte rồi kiểm cấu trúc đầu ra. Sai một byte là hỏng ảnh mà không ai thấy
 * cho tới lúc mở file. Dự án dùng nó để kiểm output và để cắt metadata khi cần
 * giữ nguyên pixel.
 */

/* ------------------------------------------------------------------ *
 * Trợ giúp dựng file ảnh tối giản
 * ------------------------------------------------------------------ */

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0)
  const out = new Uint8Array(total)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

const bytes = (...values: number[]) => Uint8Array.from(values)
const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0))

/** Segment JPEG: FF <marker> <độ dài 2 byte, TÍNH CẢ 2 byte đó> <payload>. */
function jpegSegment(marker: number, payload: Uint8Array): Uint8Array {
  const length = payload.length + 2
  return concat([
    bytes(0xff, marker, (length >> 8) & 0xff, length & 0xff),
    payload,
  ])
}

/** Liệt kê marker (trước SOS) để so cấu trúc trước/sau khi cắt. */
function jpegMarkers(buf: Uint8Array): number[] {
  const found: number[] = []
  let i = 2
  while (i + 1 < buf.length) {
    if ((buf[i] ?? 0) !== 0xff) break
    const marker = buf[i + 1] ?? 0
    found.push(marker)
    if (marker === 0xda) break // SOS: sau đây là dữ liệu nén
    const length = ((buf[i + 2] ?? 0) << 8) | (buf[i + 3] ?? 0)
    i += 2 + length
  }
  return found
}

function crc32(buf: Uint8Array): number {
  let c = ~0
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i] ?? 0
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}

const PNG_SIG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  out.set(ascii(type), 4)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

/** Đọc lại danh sách chunk PNG kèm cờ CRC có đúng hay không. */
function pngChunks(
  buf: Uint8Array
): Array<{ type: string; crcOk: boolean; length: number }> {
  const list: Array<{ type: string; crcOk: boolean; length: number }> = []
  let i = PNG_SIG.length
  while (i + 8 <= buf.length) {
    const view = new DataView(buf.buffer, buf.byteOffset + i, 8)
    const length = view.getUint32(0)
    const type = String.fromCharCode(
      buf[i + 4] ?? 0,
      buf[i + 5] ?? 0,
      buf[i + 6] ?? 0,
      buf[i + 7] ?? 0
    )
    const end = i + 12 + length
    if (end > buf.length) break
    const stored = new DataView(
      buf.buffer,
      buf.byteOffset + 8 + i + length,
      4
    ).getUint32(0)
    list.push({
      type,
      length,
      crcOk: stored === crc32(buf.subarray(i + 4, i + 8 + length)),
    })
    i = end
    if (type === "IEND") break
  }
  return list
}

/* ------------------------------------------------------------------ *
 * 1. Cắt metadata - JPEG
 * ------------------------------------------------------------------ */

const SOI = bytes(0xff, 0xd8)
const EOI = bytes(0xff, 0xd9)
const APP0 = jpegSegment(
  0xe0,
  concat([ascii("JFIF\0"), bytes(1, 1, 0, 0, 1, 0, 1, 0, 0)])
)
const APP1_EXIF = jpegSegment(
  0xe1,
  concat([
    ascii("Exif\0\0"),
    ascii("MM"),
    bytes(0, 42, 0, 0, 0, 8),
    ascii("toa do gia dinh"),
  ])
)
const APP2_ICC = jpegSegment(
  0xe2,
  concat([ascii("ICC_PROFILE\0"), bytes(1, 1, 0, 0, 0, 0)])
)
const COM = jpegSegment(0xfe, ascii("chu thich cua may anh"))
const DQT = jpegSegment(0xdb, concat([bytes(0), new Uint8Array(64).fill(16)]))
const SOF0 = jpegSegment(0xc0, bytes(8, 0, 8, 0, 8, 1, 1, 0x11, 0))
// Dữ liệu nén CỐ Ý chứa cặp FF D8 (trông y như SOI) để chứng minh bộ cắt dừng
// đúng ở SOS và không đi bới trong phần entropy.
const SCAN = concat([
  jpegSegment(0xda, bytes(1, 1, 0, 0, 63, 0)),
  bytes(0xaa, 0xff, 0x00, 0xff, 0xd8, 0x12),
])

describe("stripImageMetadata - JPEG", () => {
  it("cắt đúng APP1/APP2/COM, GIỮ SOI, APP0, DQT, SOF0, SOS và toàn bộ dữ liệu nén", () => {
    const input = concat([
      SOI,
      APP0,
      APP1_EXIF,
      APP2_ICC,
      COM,
      DQT,
      SOF0,
      SCAN,
      EOI,
    ])
    const expected = concat([SOI, APP0, DQT, SOF0, SCAN, EOI])

    const result = stripImageMetadata(input)

    expect(result.format).toBe("jpeg")
    expect(result.changed).toBe(true)
    expect(result.removed).toEqual(["APP1", "APP2", "COM"])
    expect(result.removedBytes).toBe(
      APP1_EXIF.length + APP2_ICC.length + COM.length
    )
    // Byte-for-byte: mọi thứ không phải metadata phải nguyên vẹn.
    expect(Array.from(result.bytes)).toEqual(Array.from(expected))
  })

  it("ảnh sau khi cắt vẫn hợp lệ về cấu trúc (SOI ... SOS ... EOI)", () => {
    const input = concat([SOI, APP0, APP1_EXIF, COM, DQT, SOF0, SCAN, EOI])
    const out = stripImageMetadata(input).bytes

    expect(out[0]).toBe(0xff)
    expect(out[1]).toBe(0xd8) // SOI còn nguyên
    expect(out[out.length - 2]).toBe(0xff)
    expect(out[out.length - 1]).toBe(0xd9) // EOI còn nguyên
    expect(jpegMarkers(out)).toEqual([0xe0, 0xdb, 0xc0, 0xda])
    // Không còn dấu vết chuỗi EXIF/chú thích trong file.
    const text = Buffer.from(out).toString("latin1")
    expect(text).not.toContain("Exif")
    expect(text).not.toContain("chu thich cua may anh")
  })

  it("ảnh vốn sạch: trả về CHÍNH mảng đầu vào, changed = false", () => {
    const input = concat([SOI, APP0, DQT, SOF0, SCAN, EOI])
    const result = stripImageMetadata(input)
    expect(result.changed).toBe(false)
    expect(result.removedBytes).toBe(0)
    expect(result.bytes).toBe(input) // không copy vô ích
  })

  it("JPEG cụt giữa segment: không ném, giữ nguyên phần đọc được", () => {
    const truncated = concat([SOI, APP0, bytes(0xff, 0xe1, 0x40)])
    expect(() => stripImageMetadata(truncated)).not.toThrow()
    expect(stripImageMetadata(truncated).format).toBe("jpeg")
  })
})

/* ------------------------------------------------------------------ *
 * 1b. Cắt metadata - PNG
 * ------------------------------------------------------------------ */

const IHDR = pngChunk(
  "IHDR",
  bytes(0, 0, 0, 2, 0, 0, 0, 2, 8, 6, 0, 0, 0) // 2x2, RGBA
)
const TEXT = pngChunk(
  "tEXt",
  concat([ascii("Software\0"), ascii("May anh cua toi")])
)
const ITXT = pngChunk(
  "iTXt",
  concat([ascii("Comment\0"), bytes(0, 0, 0, 0), ascii("bi mat")])
)
const EXIF_CHUNK = pngChunk(
  "eXIf",
  concat([ascii("MM"), bytes(0, 42, 0, 0, 0, 8)])
)
const IDAT = pngChunk(
  "IDAT",
  bytes(0x78, 0x9c, 0x63, 0x60, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01)
)
const IEND = pngChunk("IEND", new Uint8Array(0))

describe("stripImageMetadata - PNG", () => {
  it("bỏ tEXt/iTXt/eXIf, giữ IHDR/IDAT/IEND với CRC còn đúng", () => {
    const input = concat([PNG_SIG, IHDR, TEXT, ITXT, EXIF_CHUNK, IDAT, IEND])
    const result = stripImageMetadata(input)

    expect(result.format).toBe("png")
    expect(result.changed).toBe(true)
    expect(result.removed).toEqual(["tEXt", "iTXt", "eXIf"])
    expect(result.removedBytes).toBe(
      TEXT.length + ITXT.length + EXIF_CHUNK.length
    )

    // Chữ ký PNG phải còn nguyên 8 byte đầu.
    expect(Array.from(result.bytes.subarray(0, 8))).toEqual(Array.from(PNG_SIG))

    const chunks = pngChunks(result.bytes)
    expect(chunks.map((c) => c.type)).toEqual(["IHDR", "IDAT", "IEND"])
    // Chunk được copy NGUYÊN BYTE nên CRC không thể sai - đây là chốt chống
    // việc ai đó "tối ưu" bằng cách dựng lại chunk mà quên tính lại CRC.
    for (const chunk of chunks) expect(chunk.crcOk, chunk.type).toBe(true)
  })

  it("PNG sạch: trả về chính mảng đầu vào", () => {
    const input = concat([PNG_SIG, IHDR, IDAT, IEND])
    const result = stripImageMetadata(input)
    expect(result.changed).toBe(false)
    expect(result.bytes).toBe(input)
  })

  it("chunk khai độ dài rác: không ném, không cắt bừa", () => {
    const broken = concat([
      PNG_SIG,
      IHDR,
      bytes(0x7f, 0xff, 0xff, 0xff),
      ascii("tEXt"),
    ])
    expect(() => stripImageMetadata(broken)).not.toThrow()
    expect(stripImageMetadata(broken).changed).toBe(false)
  })
})

/* ------------------------------------------------------------------ *
 * 1c. Định dạng khác + nhận dạng
 * ------------------------------------------------------------------ */

describe("stripImageMetadata - định dạng khác", () => {
  it("file không phải JPEG/PNG (WebP) trả NGUYÊN BẢN, không ném", () => {
    const webp = concat([
      ascii("RIFF"),
      bytes(0x20, 0, 0, 0),
      ascii("WEBPVP8 "),
    ])
    const result = stripImageMetadata(webp)
    expect(result.format).toBe("other")
    expect(result.changed).toBe(false)
    expect(result.bytes).toBe(webp)
  })

  it("mảng rỗng / rác cũng không ném", () => {
    expect(() => stripImageMetadata(new Uint8Array(0))).not.toThrow()
    expect(() => stripImageMetadata(bytes(0xff, 0xd8))).not.toThrow()
    expect(stripImageMetadata(new Uint8Array(0)).format).toBe("other")
  })

  it("detectImageFormat đọc CHỮ KÝ file, không tin phần mở rộng", () => {
    expect(detectImageFormat(concat([SOI, APP0]))).toBe("jpeg")
    expect(detectImageFormat(concat([PNG_SIG, IHDR]))).toBe("png")
    expect(detectImageFormat(ascii("GIF89a"))).toBe("other")
  })
})
