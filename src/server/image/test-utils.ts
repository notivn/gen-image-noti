// Test-only helpers for the image pipeline: synthetic backgrounds, fake
// provider metadata fixtures (C2PA / XMP / IPTC / EXIF / PNG text chunks) and
// the vendor alpha map loader. Never imported by production code.
import path from "node:path"
import { pathToFileURL } from "node:url"

import sharp from "sharp"

export function concatBytes(parts: Uint8Array[]): Buffer {
  return Buffer.concat(parts.map((p) => Buffer.from(p)))
}

export const ascii = (text: string) => Buffer.from(text, "latin1")

export function jpegSegment(marker: number, payload: Uint8Array): Buffer {
  const length = payload.length + 2
  return concatBytes([
    Uint8Array.from([0xff, marker, (length >> 8) & 0xff, length & 0xff]),
    payload,
  ])
}

/** Inserts segments right after SOI. */
export function injectJpegSegments(jpeg: Buffer, segments: Buffer[]): Buffer {
  return Buffer.concat([jpeg.subarray(0, 2), ...segments, jpeg.subarray(2)])
}

function crc32(buf: Uint8Array): number {
  let c = ~0
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i] ?? 0
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}

export function pngChunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, "latin1")
  Buffer.from(data).copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

/** Inserts chunks right after IHDR. */
export function injectPngChunks(png: Buffer, chunks: Buffer[]): Buffer {
  const ihdrEnd = 8 + 12 + png.readUInt32BE(8)
  return Buffer.concat([
    png.subarray(0, ihdrEnd),
    ...chunks,
    png.subarray(ihdrEnd),
  ])
}

const XMP_PACKET =
  '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description ' +
  'xmlns:c2pa="http://c2pa.org/" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" ' +
  'Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia" ' +
  'c2pa:manifest="OpenAI ChatGPT / Google Gemini SynthID"/></rdf:RDF></x:xmpmeta>'

/** A TIFF block claiming Make "Google" + Software "Gemini" (big endian). */
function fakeProviderTiff(): Buffer {
  const make = ascii("Google\0")
  const software = ascii("Made with Google AI Gemini\0")
  const entries = 2
  const ifdSize = 2 + entries * 12 + 4
  const dataAt = 8 + ifdSize
  const out = Buffer.alloc(dataAt + make.length + software.length)
  out.write("MM", 0, "latin1")
  out.writeUInt16BE(42, 2)
  out.writeUInt32BE(8, 4)
  out.writeUInt16BE(entries, 8)
  let e = 10
  out.writeUInt16BE(0x010f, e)
  out.writeUInt16BE(2, e + 2)
  out.writeUInt32BE(make.length, e + 4)
  out.writeUInt32BE(dataAt, e + 8)
  e += 12
  out.writeUInt16BE(0x0131, e)
  out.writeUInt16BE(2, e + 2)
  out.writeUInt32BE(software.length, e + 4)
  out.writeUInt32BE(dataAt + make.length, e + 8)
  out.writeUInt32BE(0, e + 12)
  make.copy(out, dataAt)
  software.copy(out, dataAt + make.length)
  return out
}

/** Provider-like metadata segments: EXIF, XMP, ICC-ish APP2, JUMBF/C2PA APP11, IPTC APP13, COM. */
export function providerJpegSegments(): Buffer[] {
  return [
    jpegSegment(0xe1, concatBytes([ascii("Exif\0\0"), fakeProviderTiff()])),
    jpegSegment(
      0xe1,
      concatBytes([ascii("http://ns.adobe.com/xap/1.0/\0"), ascii(XMP_PACKET)])
    ),
    jpegSegment(
      0xeb,
      concatBytes([
        ascii("JP"),
        Uint8Array.from([0, 1, 0, 0, 0, 1]),
        ascii("jumbjumdc2pa urn:c2pa:openai C2PA manifest"),
      ])
    ),
    jpegSegment(
      0xed,
      ascii("Photoshop 3.0\x008BIM\x04\x04 IPTC By-line: Gemini")
    ),
    jpegSegment(0xfe, ascii("AI generated - Made with Google AI")),
  ]
}

export function providerPngChunks(): Buffer[] {
  return [
    pngChunk("tEXt", ascii("Software\0Google Gemini")),
    pngChunk(
      "iTXt",
      concatBytes([ascii("XML:com.adobe.xmp\0\0\0\0\0"), ascii(XMP_PACKET)])
    ),
    pngChunk("caBX", ascii("jumbjumdc2pa OpenAI C2PA manifest")),
    pngChunk("eXIf", fakeProviderTiff()),
  ]
}

/** Textured background (photo-like data for the watermark detector). */
export function texturedRgba(width: number, height: number): Buffer {
  const raw = Buffer.alloc(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      raw[i] = (40 + ((x * 97 + y * 13) % 90)) & 255
      raw[i + 1] = (90 + ((x * 31 + y * 71) % 70)) & 255
      raw[i + 2] = (60 + ((x * 17 + y * 53) % 110)) & 255
      raw[i + 3] = 255
    }
  }
  return raw
}

export function rgbaToPng(
  raw: Buffer,
  width: number,
  height: number
): Promise<Buffer> {
  return sharp(raw, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer()
}

export async function solidJpeg(
  width: number,
  height: number,
  color = { r: 120, g: 160, b: 200 }
): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: color } })
    .jpeg({ quality: 90 })
    .toBuffer()
}

/** Vendor embedded alpha map, loaded dynamically (vendor/ is outside tsconfig). */
export async function embeddedAlphaMap(size: number): Promise<Float32Array> {
  const file = path.join(
    process.cwd(),
    "vendor",
    "gemini-watermark-remover",
    "src",
    "core",
    "embeddedAlphaMaps.js"
  )
  const mod = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as {
    getEmbeddedAlphaMap: (size: number | string) => Float32Array
  }
  return mod.getEmbeddedAlphaMap(size)
}

/** Latin1 view of the metadata area (everything before SOS) of a JPEG. */
export function jpegHeaderText(jpeg: Buffer): string {
  let i = 2
  while (i + 3 < jpeg.length) {
    if (jpeg[i] !== 0xff) break
    const marker = jpeg[i + 1] ?? 0
    if (marker === 0xda) break
    const length = jpeg.readUInt16BE(i + 2)
    i += 2 + length
  }
  return jpeg.subarray(0, i).toString("latin1")
}
