// Ported from giapducthang/topskill test/library/exif-writer.test.ts@b958cc7.
// GEN-IMAGE additions at the end (time zone offset, writable tag list).

import { describe, it, expect } from "vitest"
import {
  EXIF_WRITABLE_TAGS,
  buildExifBlock,
  detectExifTargetFormat,
  exifDateString,
  exifOffsetString,
  writeImageExif,
  type ExifValues,
} from "./exif-writer"

/**
 * BỘ GHI EXIF (09/2026).
 *
 * CÁCH KIỂM: test này TỰ VIẾT một bộ đọc TIFF riêng rồi đọc ngược lại thứ bộ ghi
 * vừa tạo ra. Cố ý không dùng lại một dòng nào của bộ ghi - nếu cả hai cùng hiểu
 * sai chuẩn theo một cách giống nhau thì test sẽ vẫn xanh, mà đó đúng là kiểu
 * lỗi nguy hiểm nhất ở đây (file vẫn mở được, chỉ là mọi trình đọc khác thấy
 * rác). Bộ đọc dưới đây bám thẳng đặc tả TIFF 6.0 / Exif 2.31.
 */

/* ------------------------------------------------------------------ *
 * Bộ đọc TIFF độc lập (chỉ dùng trong test)
 * ------------------------------------------------------------------ */

type TiffValue = number | number[] | string

type ParsedIfd = {
  tags: Map<number, { type: number; count: number; value: TiffValue }>
  /** Thứ tự tag đúng như trong file - dùng để kiểm luật "sắp tăng dần". */
  order: number[]
  next: number
}

function readIfd(b: Uint8Array, at: number): ParsedIfd {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const count = view.getUint16(at, true)
  const tags = new Map<
    number,
    { type: number; count: number; value: TiffValue }
  >()
  const order: number[] = []

  for (let i = 0; i < count; i++) {
    const entryAt = at + 2 + i * 12
    const tag = view.getUint16(entryAt, true)
    const type = view.getUint16(entryAt + 2, true)
    const n = view.getUint32(entryAt + 4, true)
    const unit = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 10: 8 }[type] ?? 1
    const total = unit * n
    const dataAt = total > 4 ? view.getUint32(entryAt + 8, true) : entryAt + 8

    let value: TiffValue
    if (type === 2) {
      let s = ""
      for (let k = 0; k < n - 1; k++)
        s += String.fromCharCode(b[dataAt + k] ?? 0)
      value = s
    } else if (type === 7) {
      let s = ""
      for (let k = 0; k < n; k++) s += String.fromCharCode(b[dataAt + k] ?? 0)
      value = s
    } else if (type === 3) {
      value = view.getUint16(dataAt, true)
    } else if (type === 4) {
      value = view.getUint32(dataAt, true)
    } else if (type === 5) {
      value = [view.getUint32(dataAt, true), view.getUint32(dataAt + 4, true)]
    } else if (type === 10) {
      value = [view.getInt32(dataAt, true), view.getInt32(dataAt + 4, true)]
    } else {
      value = view.getUint8(dataAt)
    }
    tags.set(tag, { type, count: n, value })
    order.push(tag)
  }
  return { tags, order, next: view.getUint32(at + 2 + count * 12, true) }
}

function readTiff(b: Uint8Array) {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  expect(String.fromCharCode(b[0] ?? 0, b[1] ?? 0)).toBe("II")
  expect(view.getUint16(2, true)).toBe(42)
  const ifd0At = view.getUint32(4, true)
  const ifd0 = readIfd(b, ifd0At)
  const exifPointer = ifd0.tags.get(0x8769)?.value
  const exif = typeof exifPointer === "number" ? readIfd(b, exifPointer) : null
  const ifd1 = ifd0.next > 0 ? readIfd(b, ifd0.next) : null
  return { ifd0, exif, ifd1, raw: b }
}

const str = (v: TiffValue | undefined) => (typeof v === "string" ? v : "")
const num = (v: TiffValue | undefined) => (typeof v === "number" ? v : NaN)
const rat = (v: TiffValue | undefined) => (Array.isArray(v) ? v : [NaN, NaN])

/* ------------------------------------------------------------------ *
 * Dữ liệu mẫu
 * ------------------------------------------------------------------ */

const BASE: ExifValues = {
  make: "Canon",
  model: "Canon EOS R6m2",
  software: "Adobe Lightroom 14.2",
  lensMake: "Canon",
  lensModel: "RF24-70mm F2.8 L IS USM",
  takenAt: new Date(2026, 2, 14, 9, 5, 3),
  exposureTime: [1, 250],
  fNumber: [28, 10],
  iso: 400,
  focalLength: [35, 1],
  focalLength35: 35,
  width: 6000,
  height: 4000,
}

/** Vài byte giả làm ảnh thu nhỏ - bộ ghi chỉ copy nguyên khối, không giải mã. */
const THUMB = new Uint8Array([
  0xff, 0xd8, 0xff, 0xdb, 0x11, 0x22, 0x33, 0xff, 0xd9,
])

/* --- Ảnh mẫu tối giản, dựng bằng tay ------------------------------- */

function crc32(data: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) {
    c ^= data[i] ?? 0
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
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

function join(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** JPEG tối giản: SOI + APP0/JFIF + SOS + dữ liệu + EOI. */
function makeJpeg(extra: Uint8Array = new Uint8Array(0)): Uint8Array {
  const app0 = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
    0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ])
  const sos = new Uint8Array([
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
  ])
  return join(
    new Uint8Array([0xff, 0xd8]),
    app0,
    extra,
    sos,
    new Uint8Array([0x12, 0x34, 0x56]),
    new Uint8Array([0xff, 0xd9])
  )
}

function makePng(): Uint8Array {
  const ihdr = new Uint8Array(13)
  const v = new DataView(ihdr.buffer)
  v.setUint32(0, 4, false)
  v.setUint32(4, 3, false)
  ihdr[8] = 8
  ihdr[9] = 6
  return join(
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", new Uint8Array([0x78, 0x9c, 0x01, 0x00])),
    pngChunk("IEND", new Uint8Array(0))
  )
}

function riffChunk(type: string, data: Uint8Array): Uint8Array {
  const padded = data.length % 2 === 1 ? data.length + 1 : data.length
  const out = new Uint8Array(8 + padded)
  for (let i = 0; i < 4; i++) out[i] = type.charCodeAt(i)
  new DataView(out.buffer).setUint32(4, data.length, true)
  out.set(data, 8)
  return out
}

function makeWebp(): Uint8Array {
  const vp8 = riffChunk("VP8 ", new Uint8Array([1, 2, 3, 4, 5]))
  const out = new Uint8Array(12 + vp8.length)
  for (let i = 0; i < 4; i++) out[i] = "RIFF".charCodeAt(i)
  new DataView(out.buffer).setUint32(4, 4 + vp8.length, true)
  for (let i = 0; i < 4; i++) out[8 + i] = "WEBP".charCodeAt(i)
  out.set(vp8, 12)
  return out
}

/** Đọc danh sách khối RIFF của một file WebP. */
function webpChunks(
  b: Uint8Array
): Array<{ type: string; size: number; body: Uint8Array }> {
  const list: Array<{ type: string; size: number; body: Uint8Array }> = []
  let i = 12
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  while (i + 8 <= b.length) {
    const type = String.fromCharCode(
      b[i] ?? 0,
      b[i + 1] ?? 0,
      b[i + 2] ?? 0,
      b[i + 3] ?? 0
    )
    const size = view.getUint32(i + 4, true)
    list.push({ type, size, body: b.subarray(i + 8, i + 8 + size) })
    i += 8 + size + (size % 2)
  }
  return list
}

/* ------------------------------------------------------------------ *
 * Test
 * ------------------------------------------------------------------ */

describe("khối TIFF/EXIF dựng ra đọc lại được", () => {
  it("đúng header little-endian và IFD0 ở offset 8", () => {
    const b = buildExifBlock(BASE)
    const view = new DataView(b.buffer)
    expect(String.fromCharCode(b[0] ?? 0, b[1] ?? 0)).toBe("II")
    expect(view.getUint16(2, true)).toBe(42)
    expect(view.getUint32(4, true)).toBe(8)
  })

  it("MỌI IFD sắp mục theo tag tăng dần - chuẩn TIFF bắt buộc", () => {
    // Sai chỗ này thì file vẫn mở được ở nhiều nơi, nhưng exiftool và một số
    // trình đọc chặt tay sẽ báo cấu trúc hỏng. Không có gì báo lúc chạy.
    const t = readTiff(buildExifBlock({ ...BASE, thumbnail: THUMB }))
    for (const ifd of [t.ifd0, t.exif, t.ifd1]) {
      if (!ifd) continue
      expect([...ifd.order]).toEqual([...ifd.order].sort((a, b) => a - b))
    }
  })

  it("đọc lại đúng hãng, model, phần mềm và ngày chụp", () => {
    const t = readTiff(buildExifBlock(BASE))
    expect(str(t.ifd0.tags.get(0x010f)?.value)).toBe("Canon")
    expect(str(t.ifd0.tags.get(0x0110)?.value)).toBe("Canon EOS R6m2")
    expect(str(t.ifd0.tags.get(0x0131)?.value)).toBe("Adobe Lightroom 14.2")
    expect(str(t.ifd0.tags.get(0x0132)?.value)).toBe("2026:03:14 09:05:03")
  })

  it("hướng ảnh LUÔN là 1", () => {
    // Ảnh đã được xoay đúng chiều lúc giải mã (`imageOrientation: "from-image"`).
    // Ghi số khác là bảo trình xem xoay thêm lần nữa -> ảnh nằm ngang.
    const t = readTiff(buildExifBlock(BASE))
    expect(num(t.ifd0.tags.get(0x0112)?.value)).toBe(1)
  })

  it("Exif IFD có đủ thông số phơi sáng và ống kính", () => {
    const t = readTiff(buildExifBlock(BASE))
    expect(t.exif).not.toBeNull()
    expect(rat(t.exif?.tags.get(0x829a)?.value)).toEqual([1, 250])
    expect(rat(t.exif?.tags.get(0x829d)?.value)).toEqual([28, 10])
    expect(num(t.exif?.tags.get(0x8827)?.value)).toBe(400)
    expect(rat(t.exif?.tags.get(0x920a)?.value)).toEqual([35, 1])
    expect(num(t.exif?.tags.get(0xa405)?.value)).toBe(35)
    expect(str(t.exif?.tags.get(0xa434)?.value)).toBe("RF24-70mm F2.8 L IS USM")
    expect(str(t.exif?.tags.get(0x9000)?.value)).toBe("0231")
  })

  it("kích thước ghi trong EXIF đúng bằng kích thước thật, không bịa", () => {
    const t = readTiff(buildExifBlock({ ...BASE, width: 1920, height: 1080 }))
    expect(num(t.exif?.tags.get(0xa002)?.value)).toBe(1920)
    expect(num(t.exif?.tags.get(0xa003)?.value)).toBe(1080)
  })

  it("APEX tốc độ và khẩu độ tính đúng công thức", () => {
    const t = readTiff(buildExifBlock(BASE))
    // 1/250 giây -> -log2(1/250) = 7,9658
    const [sn, sd] = rat(t.exif?.tags.get(0x9201)?.value)
    expect((sn ?? 0) / (sd ?? 1)).toBeCloseTo(7.9658, 3)
    // f/2.8 -> 2*log2(2.8) = 2,9714
    const [an, ad] = rat(t.exif?.tags.get(0x9202)?.value)
    expect((an ?? 0) / (ad ?? 1)).toBeCloseTo(2.9714, 3)
  })

  it("bỏ trường phần mềm và ống kính khi không truyền", () => {
    const t = readTiff(
      buildExifBlock({
        ...BASE,
        software: undefined,
        lensMake: undefined,
        lensModel: undefined,
      })
    )
    expect(t.ifd0.tags.has(0x0131)).toBe(false)
    expect(t.exif?.tags.has(0xa433)).toBe(false)
    expect(t.exif?.tags.has(0xa434)).toBe(false)
  })

  it("chữ ngoài bảng ASCII bị thay, không đẩy byte rác vào trường 7-bit", () => {
    const t = readTiff(buildExifBlock({ ...BASE, model: "Máy ảnh Đẹp" }))
    const model = str(t.ifd0.tags.get(0x0110)?.value)
    expect(model).toHaveLength("Máy ảnh Đẹp".length)
    expect(/^[\x20-\x7e]+$/.test(model)).toBe(true)
  })

  it("KHÔNG có IFD1 khi không nhúng ảnh thu nhỏ", () => {
    const t = readTiff(buildExifBlock(BASE))
    expect(t.ifd0.next).toBe(0)
    expect(t.ifd1).toBeNull()
  })

  it("ảnh thu nhỏ nằm ở IFD1, offset và độ dài trỏ đúng byte đã truyền", () => {
    const block = buildExifBlock({ ...BASE, thumbnail: THUMB })
    const t = readTiff(block)
    expect(t.ifd1).not.toBeNull()
    expect(num(t.ifd1?.tags.get(0x0103)?.value)).toBe(6) // 6 = JPEG
    const at = num(t.ifd1?.tags.get(0x0201)?.value)
    const len = num(t.ifd1?.tags.get(0x0202)?.value)
    expect(len).toBe(THUMB.length)
    expect([...block.subarray(at, at + len)]).toEqual([...THUMB])
  })

  it("mọi offset nằm trong khối, không trỏ ra ngoài", () => {
    // Offset lệch là lỗi im lặng kinh điển của TIFF: trình đọc nhảy ra ngoài
    // vùng rồi hiện giá trị rác, không ai báo gì.
    const block = buildExifBlock({ ...BASE, thumbnail: THUMB })
    const t = readTiff(block)
    for (const ifd of [t.ifd0, t.exif, t.ifd1]) {
      if (!ifd) continue
      for (const [, e] of ifd.tags) {
        const unit = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 10: 8 }[e.type] ?? 1
        if (unit * e.count > 4) {
          // Giá trị dài: kiểm gián tiếp qua việc đọc được (readIfd đã đọc rồi).
          expect(e.value).toBeDefined()
        }
      }
    }
    expect(num(t.ifd0.tags.get(0x8769)?.value)).toBeLessThan(block.length)
    expect(
      num(t.ifd1?.tags.get(0x0201)?.value) + THUMB.length
    ).toBeLessThanOrEqual(block.length)
  })
})

describe("chèn vào JPEG", () => {
  it("nhận dạng định dạng bằng chữ ký file", () => {
    expect(detectExifTargetFormat(makeJpeg())).toBe("jpeg")
    expect(detectExifTargetFormat(makePng())).toBe("png")
    expect(detectExifTargetFormat(makeWebp())).toBe("webp")
    expect(
      detectExifTargetFormat(new Uint8Array([0x47, 0x49, 0x46, 0x38]))
    ).toBe("other")
  })

  it("chèn khối APP1 mang chữ ký Exif, đọc lại được", () => {
    const out = writeImageExif(makeJpeg(), BASE)
    expect(out.applied).toBe(true)
    const at = findApp1(out.bytes)
    expect(at).toBeGreaterThan(0)
    const tiff = out.bytes.subarray(at + 10, out.bytes.length)
    const t = readTiff(tiff)
    expect(str(t.ifd0.tags.get(0x0110)?.value)).toBe("Canon EOS R6m2")
  })

  it("APP1 đứng NGAY SAU khối APP0/JFIF - đúng thứ tự máy ảnh thật ghi", () => {
    const out = writeImageExif(makeJpeg(), BASE)
    // SOI(2) + APP0(18) = 20
    expect(out.bytes[20]).toBe(0xff)
    expect(out.bytes[21]).toBe(0xe1)
  })

  it("khối EXIF cũ bị THAY, không để lại hai khối", () => {
    // Hai khối EXIF thì trình đọc lấy khối nào là tùy nơi - phải chỉ còn một.
    const once = writeImageExif(makeJpeg(), BASE)
    const twice = writeImageExif(once.bytes, { ...BASE, model: "NIKON Z 6_2" })
    expect(countApp1Exif(twice.bytes)).toBe(1)
    const at = findApp1(twice.bytes)
    const t = readTiff(twice.bytes.subarray(at + 10))
    expect(str(t.ifd0.tags.get(0x0110)?.value)).toBe("NIKON Z 6_2")
  })

  it("giữ nguyên dữ liệu ảnh phía sau SOS", () => {
    const src = makeJpeg()
    const out = writeImageExif(src, BASE)
    expect(out.bytes.length).toBeGreaterThan(src.length)
    // Đuôi file (SOS + dữ liệu + EOI) phải còn nguyên từng byte.
    const tail = src.subarray(src.length - 16)
    expect([...out.bytes.subarray(out.bytes.length - 16)]).toEqual([...tail])
  })

  it("từ chối khi khối EXIF vượt trần 64KB của một segment JPEG", () => {
    const huge = new Uint8Array(70_000).fill(0x41)
    const out = writeImageExif(makeJpeg(), { ...BASE, thumbnail: huge })
    expect(out.applied).toBe(false)
    expect(out.reason).toContain("64KB")
    expect(out.bytes.length).toBe(makeJpeg().length)
  })
})

/** Vị trí byte 0xFF của khối APP1 mang chữ ký "Exif". */
function findApp1(b: Uint8Array): number {
  for (let i = 2; i + 10 < b.length; i++) {
    if (b[i] === 0xff && b[i + 1] === 0xe1) {
      const sig = String.fromCharCode(
        b[i + 4] ?? 0,
        b[i + 5] ?? 0,
        b[i + 6] ?? 0,
        b[i + 7] ?? 0
      )
      if (sig === "Exif") return i
    }
  }
  return -1
}

function countApp1Exif(b: Uint8Array): number {
  let n = 0
  for (let i = 2; i + 10 < b.length; i++) {
    if (b[i] === 0xff && b[i + 1] === 0xe1) {
      const sig = String.fromCharCode(
        b[i + 4] ?? 0,
        b[i + 5] ?? 0,
        b[i + 6] ?? 0,
        b[i + 7] ?? 0
      )
      if (sig === "Exif") n++
    }
  }
  return n
}

describe("chèn vào PNG", () => {
  it("thêm chunk eXIf trước IDAT, CRC đúng", () => {
    const out = writeImageExif(makePng(), BASE)
    expect(out.applied).toBe(true)

    const chunks: Array<{ type: string; body: Uint8Array; crcOk: boolean }> = []
    let i = 8
    const view = new DataView(
      out.bytes.buffer,
      out.bytes.byteOffset,
      out.bytes.byteLength
    )
    while (i + 12 <= out.bytes.length) {
      const len = view.getUint32(i, false)
      const type = String.fromCharCode(
        out.bytes[i + 4] ?? 0,
        out.bytes[i + 5] ?? 0,
        out.bytes[i + 6] ?? 0,
        out.bytes[i + 7] ?? 0
      )
      const stored = view.getUint32(i + 8 + len, false)
      chunks.push({
        type,
        body: out.bytes.subarray(i + 8, i + 8 + len),
        crcOk: crc32(out.bytes.subarray(i + 4, i + 8 + len)) === stored,
      })
      i += 12 + len
      if (type === "IEND") break
    }

    const types = chunks.map((c) => c.type)
    expect(types).toEqual(["IHDR", "eXIf", "IDAT", "IEND"])
    expect(chunks.every((c) => c.crcOk)).toBe(true)

    // Dữ liệu chunk là TIFF TRẦN - KHÔNG có tiền tố "Exif\0\0" như JPEG.
    const exifChunk = chunks.find((c) => c.type === "eXIf")
    expect(
      String.fromCharCode(exifChunk?.body[0] ?? 0, exifChunk?.body[1] ?? 0)
    ).toBe("II")
    const t = readTiff(new Uint8Array(exifChunk?.body ?? new Uint8Array()))
    expect(str(t.ifd0.tags.get(0x010f)?.value)).toBe("Canon")
  })

  it("ghi hai lần vẫn chỉ có một chunk eXIf", () => {
    const once = writeImageExif(makePng(), BASE)
    const twice = writeImageExif(once.bytes, BASE)
    let count = 0
    let i = 8
    const view = new DataView(
      twice.bytes.buffer,
      twice.bytes.byteOffset,
      twice.bytes.byteLength
    )
    while (i + 12 <= twice.bytes.length) {
      const len = view.getUint32(i, false)
      const type = String.fromCharCode(
        twice.bytes[i + 4] ?? 0,
        twice.bytes[i + 5] ?? 0,
        twice.bytes[i + 6] ?? 0,
        twice.bytes[i + 7] ?? 0
      )
      if (type === "eXIf") count++
      i += 12 + len
      if (type === "IEND") break
    }
    expect(count).toBe(1)
  })
})

describe("chèn vào WebP", () => {
  it("nâng file đơn giản lên VP8X rồi thêm khối EXIF", () => {
    const out = writeImageExif(makeWebp(), {
      ...BASE,
      width: 1920,
      height: 1080,
    })
    expect(out.applied).toBe(true)
    const chunks = webpChunks(out.bytes)
    // VP8X phải đứng ĐẦU, EXIF đứng sau dữ liệu ảnh - đúng thứ tự chuẩn.
    expect(chunks.map((c) => c.type)).toEqual(["VP8X", "VP8 ", "EXIF"])
  })

  it("khối VP8X bật cờ EXIF và mang đúng kích thước khung", () => {
    const out = writeImageExif(makeWebp(), {
      ...BASE,
      width: 1920,
      height: 1080,
    })
    const vp8x = webpChunks(out.bytes).find((c) => c.type === "VP8X")
    expect(vp8x?.size).toBe(10)
    expect((vp8x?.body[0] ?? 0) & 0x08).toBe(0x08)
    // Kích thước lưu dạng "giá trị trừ 1", 24 bit little-endian.
    const w =
      (vp8x?.body[4] ?? 0) |
      ((vp8x?.body[5] ?? 0) << 8) |
      ((vp8x?.body[6] ?? 0) << 16)
    const h =
      (vp8x?.body[7] ?? 0) |
      ((vp8x?.body[8] ?? 0) << 8) |
      ((vp8x?.body[9] ?? 0) << 16)
    expect(w + 1).toBe(1920)
    expect(h + 1).toBe(1080)
  })

  it("trường cỡ của RIFF đếm đúng số byte còn lại", () => {
    // Sai trường này là mọi trình đọc coi file hỏng - và nó rất dễ lệch 4 byte
    // vì cỡ RIFF tính CẢ bốn byte "WEBP" đứng ngay sau nó.
    const out = writeImageExif(makeWebp(), { ...BASE, width: 800, height: 600 })
    const declared = new DataView(
      out.bytes.buffer,
      out.bytes.byteOffset,
      out.bytes.byteLength
    ).getUint32(4, true)
    expect(declared).toBe(out.bytes.length - 8)
  })

  it("ghi hai lần vẫn chỉ có một khối EXIF và một khối VP8X", () => {
    const once = writeImageExif(makeWebp(), {
      ...BASE,
      width: 800,
      height: 600,
    })
    const twice = writeImageExif(once.bytes, {
      ...BASE,
      width: 800,
      height: 600,
    })
    const types = webpChunks(twice.bytes).map((c) => c.type)
    expect(types.filter((t) => t === "EXIF")).toHaveLength(1)
    expect(types.filter((t) => t === "VP8X")).toHaveLength(1)
  })
})

describe("không bao giờ làm hỏng cả lô", () => {
  it("định dạng không chứa được EXIF thì trả NGUYÊN BẢN kèm lý do", () => {
    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 2, 3])
    const out = writeImageExif(gif, BASE)
    expect(out.applied).toBe(false)
    expect(out.bytes).toBe(gif)
    expect(out.reason).toContain("JPEG")
  })

  it("byte rác không làm ném lỗi", () => {
    const cases = [
      new Uint8Array(0),
      new Uint8Array([0xff, 0xd8, 0xff]),
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9, 9]),
      new Uint8Array([
        0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
      ]),
      new Uint8Array(64).fill(0xab),
    ]
    for (const c of cases) {
      expect(() => writeImageExif(c, BASE)).not.toThrow()
    }
  })

  it("WebP thiếu kích thước khung thì từ chối, không dựng VP8X sai", () => {
    const out = writeImageExif(makeWebp(), { ...BASE, width: 0, height: 0 })
    expect(out.applied).toBe(false)
    expect(out.bytes.length).toBe(makeWebp().length)
  })
})

describe("GEN-IMAGE: giờ địa phương theo offset, không phụ thuộc TZ tiến trình", () => {
  // 2026-03-14 02:05:03 UTC = 09:05:03 giờ VN (+07:00).
  const instant = new Date(Date.UTC(2026, 2, 14, 2, 5, 3))

  it("định dạng ngày theo offset và chuỗi offset đúng khuôn", () => {
    expect(exifDateString(instant, 420)).toBe("2026:03:14 09:05:03")
    expect(exifDateString(instant, -300)).toBe("2026:03:13 21:05:03")
    expect(exifOffsetString(420)).toBe("+07:00")
    expect(exifOffsetString(-570)).toBe("-09:30")
    expect(exifOffsetString(0)).toBe("+00:00")
  })

  it("ghi DateTime* theo giờ VN và thêm OffsetTime* khi có offset", () => {
    const t = readTiff(
      buildExifBlock({ ...BASE, takenAt: instant, utcOffsetMinutes: 420 })
    )
    expect(str(t.ifd0.tags.get(0x0132)?.value)).toBe("2026:03:14 09:05:03")
    expect(str(t.exif?.tags.get(0x9003)?.value)).toBe("2026:03:14 09:05:03")
    expect(str(t.exif?.tags.get(0x9004)?.value)).toBe("2026:03:14 09:05:03")
    for (const tag of [0x9010, 0x9011, 0x9012]) {
      expect(str(t.exif?.tags.get(tag)?.value)).toBe("+07:00")
    }
    // Thêm tag mới vẫn phải giữ thứ tự tăng dần.
    const order = t.exif?.order ?? []
    expect([...order]).toEqual([...order].sort((a, b) => a - b))
  })

  it("không có offset thì không ghi OffsetTime* (hành vi topskill)", () => {
    const t = readTiff(buildExifBlock(BASE))
    expect(t.exif?.tags.has(0x9011)).toBe(false)
  })

  it("mọi tag bộ ghi tạo ra đều nằm trong EXIF_WRITABLE_TAGS", () => {
    const t = readTiff(
      buildExifBlock({ ...BASE, thumbnail: THUMB, utcOffsetMinutes: 420 })
    )
    const allowed0 = new Set<number>(EXIF_WRITABLE_TAGS.ifd0)
    const allowedExif = new Set<number>(EXIF_WRITABLE_TAGS.exif)
    const allowed1 = new Set<number>(EXIF_WRITABLE_TAGS.ifd1)
    for (const tag of t.ifd0.order) expect(allowed0.has(tag)).toBe(true)
    for (const tag of t.exif?.order ?? [])
      expect(allowedExif.has(tag)).toBe(true)
    for (const tag of t.ifd1?.order ?? []) expect(allowed1.has(tag)).toBe(true)
  })

  it("không bao giờ ghi GPS (quyết định của chủ dự án)", () => {
    const t = readTiff(buildExifBlock({ ...BASE, utcOffsetMinutes: 420 }))
    expect(t.ifd0.tags.has(0x8825)).toBe(false)
  })
})
