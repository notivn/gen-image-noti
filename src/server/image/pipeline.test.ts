// End-to-end tests of the post-processing pipeline on fixtures carrying fake
// provider metadata (C2PA / JUMBF / XMP / IPTC / EXIF / PNG text chunks), plus
// source-position tests that lock the step order.
import { readFileSync } from "node:fs"
import path from "node:path"

import sharp from "sharp"
import { describe, expect, it } from "vitest"

import { DEFAULT_LOGO_PLACEMENT } from "@/lib/logo-grid"

import { readJpegExif, readJpegStructure } from "./exif/exif-read"
import { renderFakeImage } from "./fake-render"
import {
  cameraFileName,
  processGeneratedImage,
  renderFromMaster,
  type ExifOptions,
} from "./pipeline"
import {
  injectJpegSegments,
  injectPngChunks,
  jpegHeaderText,
  providerJpegSegments,
  providerPngChunks,
  rgbaToPng,
  texturedRgba,
} from "./test-utils"

const NOW = new Date(Date.UTC(2026, 11, 9, 5, 0, 0)) // 12:00 VN
/** No Google-made phone here so a raw byte scan for "Google" is meaningful. */
const NON_GOOGLE = ["iPhone 16 Pro", "iPhone 15", "SM-S928B", "SM-A556E"]

function exifOpts(over: Partial<ExifOptions> = {}): ExifOptions {
  return {
    devices: NON_GOOGLE,
    daysBack: 30,
    seed: 4242,
    sequence: 0,
    now: NOW,
    timeZone: "Asia/Ho_Chi_Minh",
    ...over,
  }
}

const FORBIDDEN = [
  "c2pa",
  "C2PA",
  "jumb",
  "OpenAI",
  "Gemini",
  "Google",
  "SynthID",
  "Made with",
  "AI generated",
  "http://ns.adobe.com/xap",
  "Photoshop",
  "IPTC",
]

async function providerJpeg(width: number, height: number): Promise<Buffer> {
  const jpg = await sharp(texturedRgba(width, height), {
    raw: { width, height, channels: 4 },
  })
    .jpeg({ quality: 92 })
    .toBuffer()
  return injectJpegSegments(jpg, providerJpegSegments())
}

async function providerPng(width: number, height: number): Promise<Buffer> {
  const png = await rgbaToPng(texturedRgba(width, height), width, height)
  return injectPngChunks(png, providerPngChunks())
}

function expectCleanHeader(jpg: Buffer) {
  const header = jpegHeaderText(jpg)
  for (const token of FORBIDDEN) expect(header, token).not.toContain(token)
}

describe("fixtures really carry provider metadata", () => {
  it("JPEG and PNG fixtures contain the tokens we later expect gone", async () => {
    const jpg = await providerJpeg(64, 48)
    const header = jpegHeaderText(jpg)
    for (const token of [
      "c2pa",
      "jumb",
      "OpenAI",
      "Gemini",
      "Google",
      "Made with",
    ]) {
      expect(header).toContain(token)
    }
    const meta = await sharp(jpg).metadata()
    expect(meta.xmp).toBeTruthy()
    const png = await providerPng(64, 48)
    expect(png.toString("latin1")).toContain("caBX")
    expect(png.toString("latin1")).toContain("Gemini")
  })
})

describe("processGeneratedImage", () => {
  it("JPEG with C2PA/XMP/IPTC/EXIF -> clean JPEG, same size, only our EXIF", async () => {
    const raw = await providerJpeg(640, 800)
    const out = await processGeneratedImage({
      raw,
      provider: "chatgpt",
      watermarkRemoval: true,
      synthidRemoval: false,
      exif: exifOpts(),
    })

    const meta = await sharp(out.jpg.buffer).metadata()
    expect(meta.format).toBe("jpeg")
    expect([meta.width, meta.height]).toEqual([640, 800])
    expect(meta.xmp).toBeUndefined()
    expect(meta.iptc).toBeUndefined()
    expect(meta.icc).toBeUndefined()
    expectCleanHeader(out.jpg.buffer)

    // Only SOI/APP0/APP1(Exif)/DQT/SOF/DHT/SOS before the scan.
    const markers = readJpegStructure(out.jpg.buffer).segments.map(
      (s) => s.marker
    )
    // mozjpeg may omit APP0/JFIF; APP1 (our EXIF) must be the only other APPn.
    const app = markers.filter((m) => m >= 0xe0 && m <= 0xef)
    expect(app.filter((m) => m === 0xe1)).toHaveLength(1)
    expect(app.every((m) => m === 0xe0 || m === 0xe1)).toBe(true)
    expect(markers).not.toContain(0xfe)

    const exif = readJpegExif(out.jpg.buffer)
    expect(exif).not.toBeNull()
    expect(NON_GOOGLE).toContain(exif!.parsed.ifd0.entries.get(0x0110)?.value)
    expect(exif!.parsed.exif?.entries.get(0xa002)?.value).toBe(640)
    expect(exif!.parsed.exif?.entries.get(0xa003)?.value).toBe(800)
    expect(exif!.parsed.exif?.entries.get(0x9011)?.value).toBe("+07:00")
    expect(out.watermark.applied).toBe(false) // chatgpt: step skipped

    // Master: PNG, same size, no metadata chunks.
    const masterMeta = await sharp(out.master.buffer).metadata()
    expect(masterMeta.format).toBe("png")
    expect([out.master.width, out.master.height]).toEqual([640, 800])
    const masterText = out.master.buffer.toString("latin1")
    for (const chunk of ["tEXt", "iTXt", "zTXt", "eXIf", "caBX", "iCCP"]) {
      expect(masterText).not.toContain(chunk)
    }

    // Thumb: WebP <= 512 px, no metadata.
    const thumb = await sharp(out.thumb.buffer).metadata()
    expect(thumb.format).toBe("webp")
    expect(Math.max(thumb.width ?? 0, thumb.height ?? 0)).toBe(512)
    expect(thumb.exif).toBeUndefined()
    expect(thumb.xmp).toBeUndefined()

    expect(out.jpg.fileName).toMatch(/^IMG_\d{8}_\d{6}\.jpg$/)
    expect(out.jpg.fileName).toBe(
      `IMG_${out.exif.takenAtLocal.replace(/[^0-9]/g, "").slice(0, 8)}_${out.exif.takenAtLocal.replace(/[^0-9]/g, "").slice(8)}.jpg`
    )
    expect(JSON.parse(JSON.stringify(out.exif))).toEqual(out.exif)
  })

  it("PNG with tEXt/iTXt/caBX/eXIf -> clean JPEG", async () => {
    const out = await processGeneratedImage({
      raw: await providerPng(512, 512),
      provider: "chatgpt",
      watermarkRemoval: false,
      synthidRemoval: false,
      exif: exifOpts({ sequence: 3 }),
    })
    const meta = await sharp(out.jpg.buffer).metadata()
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 512, 512])
    expectCleanHeader(out.jpg.buffer)
  })

  it("never resizes and keeps quality high (q95 4:4:4)", async () => {
    const out = await processGeneratedImage({
      raw: await rgbaToPng(texturedRgba(1000, 750), 1000, 750),
      provider: "chatgpt",
      watermarkRemoval: false,
      synthidRemoval: false,
      exif: exifOpts(),
    })
    const meta = await sharp(out.jpg.buffer).metadata()
    expect([meta.width, meta.height]).toEqual([1000, 750])
    expect(meta.chromaSubsampling).toBe("4:4:4")
  })

  it("gemini: removes the visible watermark from the raw bytes first", async () => {
    const raw = await renderFakeImage({
      prompt: "nguoi cam san pham",
      provider: "gemini",
      width: 1024,
      height: 1024,
      seed: 7,
    })
    const out = await processGeneratedImage({
      raw,
      provider: "gemini",
      watermarkRemoval: true,
      synthidRemoval: false,
      exif: exifOpts(),
    })
    expect(out.watermark).toMatchObject({ applied: true, removed: true })
    expect(out.watermark.tier).toBeTruthy()

    const disabled = await processGeneratedImage({
      raw,
      provider: "gemini",
      watermarkRemoval: false,
      synthidRemoval: false,
      exif: exifOpts(),
    })
    expect(disabled.watermark.applied).toBe(false)
  }, 60_000)

  it("20 images of one batch: different EXIF, never the same second", async () => {
    const raw = await rgbaToPng(texturedRgba(96, 128), 96, 128)
    const results = []
    for (let k = 0; k < 20; k++) {
      results.push(
        await processGeneratedImage({
          raw,
          provider: "chatgpt",
          watermarkRemoval: false,
          synthidRemoval: false,
          exif: exifOpts({ seed: 99, sequence: k, devices: [] }),
        })
      )
    }
    const seconds = results.map((r) => r.exif.takenAtLocal)
    expect(new Set(seconds).size).toBe(20)
    expect(new Set(results.map((r) => r.jpg.fileName)).size).toBe(20)
    const signatures = results.map(
      (r) =>
        `${r.exif.model}|${r.exif.exposureTime}|${r.exif.iso}|${r.exif.takenAtLocal}`
    )
    expect(new Set(signatures).size).toBe(20)
    expect(new Set(results.map((r) => r.exif.model)).size).toBeGreaterThan(3)
    for (const r of results) {
      expect(new Date(r.exif.takenAt).getTime()).toBeLessThanOrEqual(
        NOW.getTime()
      )
    }
  }, 60_000)

  it("same inputs -> same EXIF (deterministic seed)", async () => {
    const raw = await rgbaToPng(texturedRgba(64, 64), 64, 64)
    const a = await processGeneratedImage({
      raw,
      provider: "chatgpt",
      watermarkRemoval: false,
      synthidRemoval: false,
      exif: exifOpts({ sequence: 5 }),
    })
    const b = await processGeneratedImage({
      raw,
      provider: "chatgpt",
      watermarkRemoval: false,
      synthidRemoval: false,
      exif: exifOpts({ sequence: 5 }),
    })
    expect(a.exif).toEqual(b.exif)
    expect(a.jpg.buffer.equals(b.jpg.buffer)).toBe(true)
  })

  it("rejects non-images with a typed error", async () => {
    await expect(
      processGeneratedImage({
        raw: Buffer.from("nope"),
        provider: "chatgpt",
        watermarkRemoval: false,
        synthidRemoval: false,
        exif: exifOpts(),
      })
    ).rejects.toMatchObject({
      name: "ImagePipelineError",
      code: "decode_failed",
    })
  })
})

describe("logo on master", () => {
  async function redLogo(w: number, h: number): Promise<Buffer> {
    return sharp({
      create: {
        width: w,
        height: h,
        channels: 4,
        background: { r: 255, g: 0, b: 0, alpha: 1 },
      },
    })
      .png()
      .toBuffer()
  }

  async function whiteMaster(w: number, h: number): Promise<Buffer> {
    return sharp({
      create: {
        width: w,
        height: h,
        channels: 3,
        background: { r: 255, g: 255, b: 255 },
      },
    })
      .png()
      .toBuffer()
  }

  async function pixel(jpg: Buffer, x: number, y: number) {
    const { data, info } = await sharp(jpg)
      .raw()
      .toBuffer({ resolveWithObject: true })
    const i = (y * info.width + x) * info.channels
    return [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0]
  }

  it("opacity 1.0 vs 0.3 at cell (5,5); logo stays inside its cell", async () => {
    const master = await whiteMaster(600, 600)
    const logo = await redLogo(200, 100)
    const full = await renderFromMaster(master, {
      logo: {
        png: logo,
        placement: { ...DEFAULT_LOGO_PLACEMENT, row: 5, col: 5, opacity: 1 },
      },
      exif: exifOpts(),
    })
    const faint = await renderFromMaster(master, {
      logo: {
        png: logo,
        placement: { ...DEFAULT_LOGO_PLACEMENT, row: 5, col: 5, opacity: 0.3 },
      },
      exif: exifOpts(),
    })
    // Cell (5,5) = [500,600) x [500,600); logo centered at (550,550).
    const [r1, g1] = await pixel(full.jpg.buffer, 550, 550)
    expect(r1).toBeGreaterThan(240)
    expect(g1).toBeLessThan(20)
    const [r2, g2] = await pixel(faint.jpg.buffer, 550, 550)
    expect(r2).toBeGreaterThan(240)
    // 0.3 * 0 + 0.7 * 255 = 178.5
    expect(g2).toBeGreaterThan(165)
    expect(g2).toBeLessThan(192)
    // Outside the cell stays white.
    const [, gOut] = await pixel(full.jpg.buffer, 495, 550)
    expect(gOut).toBeGreaterThan(245)
    // Same size as master, still verified.
    expect([full.width, full.height]).toEqual([600, 600])
  })

  it("cell (0,0) and (2,3) land in the right place", async () => {
    const master = await whiteMaster(600, 600)
    const logo = await redLogo(100, 100)
    const tl = await renderFromMaster(master, {
      logo: {
        png: logo,
        placement: { ...DEFAULT_LOGO_PLACEMENT, row: 0, col: 0 },
      },
      exif: exifOpts(),
    })
    expect((await pixel(tl.jpg.buffer, 50, 50))[1]).toBeLessThan(20)
    expect((await pixel(tl.jpg.buffer, 150, 150))[1]).toBeGreaterThan(245)
    const mid = await renderFromMaster(master, {
      logo: {
        png: logo,
        placement: { ...DEFAULT_LOGO_PLACEMENT, row: 2, col: 3 },
      },
      exif: exifOpts(),
    })
    // row 2 => y 200..300, col 3 => x 300..400
    expect((await pixel(mid.jpg.buffer, 350, 250))[1]).toBeLessThan(20)
    expect((await pixel(mid.jpg.buffer, 250, 250))[1]).toBeGreaterThan(245)
  })

  it("re-export from the same master without logo has no logo", async () => {
    const master = await whiteMaster(300, 300)
    const plain = await renderFromMaster(master, { exif: exifOpts() })
    expect((await pixel(plain.jpg.buffer, 275, 275))[1]).toBeGreaterThan(245)
  })
})

describe("cameraFileName", () => {
  it("uses the wall clock of the given offset", () => {
    const at = new Date(Date.UTC(2026, 0, 2, 17, 4, 5))
    expect(cameraFileName(at, 420)).toBe("IMG_20260103_000405.jpg")
  })
})

describe("source order is locked (silent failure if reordered)", () => {
  const src = readFileSync(
    path.join(process.cwd(), "src", "server", "image", "pipeline.ts"),
    "utf8"
  )
  const body = (name: string) => {
    const start = src.indexOf(`export async function ${name}(`)
    expect(start).toBeGreaterThan(-1)
    const next = src.indexOf("\nexport ", start + 1)
    return src.slice(start, next === -1 ? undefined : next)
  }

  it("watermark removal runs on raw bytes BEFORE the master encode", () => {
    const fn = body("processGeneratedImage")
    const wm = fn.indexOf("removeGeminiWatermarks([input.raw])")
    const master = fn.indexOf("toMasterPng(")
    const render = fn.indexOf("renderFromMaster(")
    expect(wm).toBeGreaterThan(-1)
    expect(master).toBeGreaterThan(wm)
    expect(render).toBeGreaterThan(master)
  })

  it("logo -> JPEG encode -> EXIF write, EXIF receives the ENCODED bytes", () => {
    const fn = body("renderFromMaster")
    const logo = fn.indexOf("composePixels(master, opts.logo)")
    const jpeg = fn.indexOf("encodeJpeg(")
    const exif = fn.indexOf("writeImageExif(")
    const thumb = fn.indexOf("renderWebpThumb(")
    const verify = fn.indexOf("verifyOutput(")
    expect(logo).toBeGreaterThan(-1)
    expect(jpeg).toBeGreaterThan(logo)
    expect(exif).toBeGreaterThan(jpeg)
    expect(fn.slice(exif, exif + 40)).toContain("writeImageExif(encoded")
    expect(thumb).toBeGreaterThan(exif)
    expect(verify).toBeGreaterThan(thumb)
  })

  it("the JPEG encoder is never asked to keep metadata", () => {
    expect(src).not.toMatch(
      /withMetadata|keepMetadata|withExif|keepExif|keepIccProfile|withIccProfile/
    )
    expect(src.match(/\.jpeg\(/g) ?? []).toHaveLength(1)
  })

  it("no resize of the generated image in the pipeline", () => {
    expect(src).not.toMatch(/\.resize\(/)
  })
})
