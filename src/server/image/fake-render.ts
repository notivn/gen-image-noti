// Deterministic placeholder images for GATEWAY_FAKE mode and tests: a
// colorful textured background with the (shortened) prompt drawn on top. For
// provider "gemini" a visible sparkle watermark is stamped exactly the way the
// vendored remover expects (embedded alpha map, detectWatermarkConfig
// position), so the real removal step runs end to end without an account.
import path from "node:path"
import { pathToFileURL } from "node:url"

import sharp from "sharp"

import { createRng, mixSeed, seedFromString } from "./rng"

export type FakeRenderInput = {
  prompt: string
  provider: "chatgpt" | "gemini"
  width: number
  height: number
  seed: number
}

type WatermarkConfig = {
  logoSize: number
  marginRight: number
  marginBottom: number
}

type VendorModules = {
  getEmbeddedAlphaMap: (size: number | string) => Float32Array | null
  detectWatermarkConfig: (w: number, h: number) => WatermarkConfig
  calculateWatermarkPosition: (
    w: number,
    h: number,
    config: WatermarkConfig
  ) => { x: number; y: number; width: number; height: number }
}

let vendorPromise: Promise<VendorModules> | null = null

/** Loads the two vendor modules by filesystem path (never bundled). */
function loadVendor(): Promise<VendorModules> {
  if (!vendorPromise) {
    const core = path.join(
      /*turbopackIgnore: true*/ process.cwd(),
      "vendor",
      "gemini-watermark-remover",
      "src",
      "core"
    )
    const load = (file: string) =>
      import(
        /* webpackIgnore: true */ /* turbopackIgnore: true */ /* @vite-ignore */
        pathToFileURL(path.join(core, file)).href
      )
    vendorPromise = Promise.all([
      load("embeddedAlphaMaps.js"),
      load("watermarkConfig.js"),
    ]).then(([alpha, config]) => ({
      getEmbeddedAlphaMap: alpha.getEmbeddedAlphaMap,
      detectWatermarkConfig: config.detectWatermarkConfig,
      calculateWatermarkPosition: config.calculateWatermarkPosition,
    }))
    vendorPromise.catch(() => {
      vendorPromise = null
    })
  }
  return vendorPromise
}

const MAX_EDGE = 4096

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
}

function shorten(prompt: string, max = 80): string {
  const clean = prompt.replace(/\s+/g, " ").trim()
  if (clean.length <= max) return clean
  return `${clean.slice(0, max - 3).trimEnd()}...`
}

/** Greedy word wrap for the SVG caption. */
function wrap(text: string, perLine: number, maxLines: number): string[] {
  const words = text.split(" ")
  const lines: string[] = []
  let line = ""
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (next.length > perLine && line) {
      lines.push(line)
      line = word
      if (lines.length === maxLines) break
    } else {
      line = next
    }
  }
  if (line && lines.length < maxLines) lines.push(line)
  return lines
}

function hsl(h: number, s: number, l: number): [number, number, number] {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }
  return [f(0) * 255, f(8) * 255, f(4) * 255]
}

/** Textured diagonal gradient with soft blobs (RGBA raw). */
function background(width: number, height: number, seed: number): Buffer {
  const rng = createRng(seed)
  const hue = rng() * 360
  const c1 = hsl(hue, 0.65, 0.55)
  const c2 = hsl((hue + 120 + rng() * 60) % 360, 0.6, 0.45)
  const blobs = Array.from({ length: 5 }, () => ({
    x: rng() * width,
    y: rng() * height,
    r: (0.15 + rng() * 0.25) * Math.min(width, height),
    color: hsl((hue + rng() * 360) % 360, 0.7, 0.6),
  }))
  const raw = Buffer.alloc(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = (x / width + y / height) / 2
      let r = c1[0] * (1 - t) + c2[0] * t
      let g = c1[1] * (1 - t) + c2[1] * t
      let b = c1[2] * (1 - t) + c2[2] * t
      for (const blob of blobs) {
        const dx = x - blob.x
        const dy = y - blob.y
        const w = Math.exp(-(dx * dx + dy * dy) / (2 * blob.r * blob.r)) * 0.5
        r = r * (1 - w) + blob.color[0] * w
        g = g * (1 - w) + blob.color[1] * w
        b = b * (1 - w) + blob.color[2] * w
      }
      // Fine deterministic texture so detectors see photo-like data.
      const n = ((x * 97 + y * 13) % 23) - 11
      const i = (y * width + x) * 4
      raw[i] = Math.max(0, Math.min(255, Math.round(r + n)))
      raw[i + 1] = Math.max(0, Math.min(255, Math.round(g - n)))
      raw[i + 2] = Math.max(0, Math.min(255, Math.round(b + n / 2)))
      raw[i + 3] = 255
    }
  }
  return raw
}

function captionSvg(
  prompt: string,
  provider: string,
  width: number,
  height: number
): Buffer {
  const fontSize = Math.max(14, Math.round(Math.min(width, height) / 22))
  const perLine = Math.max(10, Math.floor((width * 0.8) / (fontSize * 0.55)))
  const lines = wrap(shorten(prompt), perLine, 3)
  const boxH = Math.round(fontSize * (lines.length + 1.8) * 1.25)
  const boxY = Math.round(height * 0.12)
  const tspans = lines
    .map(
      (line, k) =>
        `<tspan x="50%" dy="${k === 0 ? 0 : 1.25}em">${escapeXml(line)}</tspan>`
    )
    .join("")
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      `<rect x="${Math.round(width * 0.06)}" y="${boxY}" width="${Math.round(width * 0.88)}" height="${boxH}" rx="${Math.round(fontSize * 0.6)}" fill="#000000" fill-opacity="0.35"/>` +
      `<text x="50%" y="${boxY + Math.round(fontSize * 1.4)}" text-anchor="middle" font-family="sans-serif" font-size="${fontSize}" fill="#ffffff">` +
      `<tspan x="50%" font-size="${Math.round(fontSize * 0.7)}" fill-opacity="0.8">FAKE ${escapeXml(provider.toUpperCase())}</tspan>` +
      `<tspan x="50%" dy="1.4em"></tspan>${tspans}</text></svg>`
  )
}

/**
 * Stamps a white visible watermark with the vendor's embedded alpha map:
 * watermarked = a * 255 + (1 - a) * original (same formula the remover inverts).
 */
async function stampGeminiWatermark(
  raw: Buffer,
  width: number,
  height: number
): Promise<void> {
  const vendor = await loadVendor()
  const config = vendor.detectWatermarkConfig(width, height)
  const alpha = vendor.getEmbeddedAlphaMap(config.logoSize)
  if (!alpha) return
  const pos = vendor.calculateWatermarkPosition(width, height, config)
  const size = config.logoSize
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const a = alpha[row * size + col] ?? 0
      if (a <= 0) continue
      const x = pos.x + col
      const y = pos.y + row
      if (x < 0 || y < 0 || x >= width || y >= height) continue
      const i = (y * width + x) * 4
      for (let ch = 0; ch < 3; ch++) {
        const orig = raw[i + ch] ?? 0
        raw[i + ch] = Math.max(
          0,
          Math.min(255, Math.round(a * 255 + (1 - a) * orig))
        )
      }
    }
  }
}

export async function renderFakeImage(input: FakeRenderInput): Promise<Buffer> {
  const width = Math.max(64, Math.min(MAX_EDGE, Math.round(input.width)))
  const height = Math.max(64, Math.min(MAX_EDGE, Math.round(input.height)))
  const seed = mixSeed(input.seed, seedFromString(input.prompt))

  const withText = await sharp(background(width, height, seed), {
    raw: { width, height, channels: 4 },
  })
    .composite([
      { input: captionSvg(input.prompt, input.provider, width, height) },
    ])
    .raw()
    .toBuffer({ resolveWithObject: true })
  const raw = withText.data

  if (input.provider === "gemini") {
    await stampGeminiWatermark(raw, width, height)
  }
  return sharp(raw, { raw: { width, height, channels: 4 } })
    .removeAlpha()
    .png({ compressionLevel: 6 })
    .toBuffer()
}
