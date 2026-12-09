// Logo preset preview for the Kho -> Logo editor: a neutral sample "photo" (SVG, also shown by the browser as a data
// URL) and the server-side "Xem ảnh thật" render, which composites the logo with the SAME prepareLogoOverlay /
// computeLogoRect code the export pipeline uses, at the base image's full size, then scales the result down for display.
import sharp from "sharp"

import type { LogoPlacement } from "@/lib/logo-grid"

import { prepareLogoOverlay } from "./logo"

const SAMPLE_SIZES = {
  "1:1": { width: 1024, height: 1024 },
  "4:5": { width: 1024, height: 1280 },
  "9:16": { width: 864, height: 1536 },
} as const
export type LogoSampleAspect = keyof typeof SAMPLE_SIZES

/**
 * A calm product-photo-like scene (table, backdrop, a bottle and a box) in warm neutral tones, so both light and dark
 * logos stay visible somewhere on it. Pure string, deterministic.
 */
export function logoSampleSvg(aspect: LogoSampleAspect): {
  svg: string
  width: number
  height: number
} {
  const { width: w, height: h } = SAMPLE_SIZES[aspect]
  const table = Math.round(h * 0.62)
  const cx = w / 2
  const bottleW = Math.round(w * 0.16)
  const bottleH = Math.round(h * 0.3)
  const boxW = Math.round(w * 0.26)
  const boxH = Math.round(h * 0.16)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs>
<linearGradient id="wall" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#efe6dc"/><stop offset="0.55" stop-color="#d9c9b8"/><stop offset="1" stop-color="#b9a48f"/></linearGradient>
<linearGradient id="desk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a6a4f"/><stop offset="1" stop-color="#5b4332"/></linearGradient>
<radialGradient id="light" cx="0.25" cy="0.15" r="0.7"><stop offset="0" stop-color="#fff8ee" stop-opacity="0.85"/><stop offset="1" stop-color="#fff8ee" stop-opacity="0"/></radialGradient>
<linearGradient id="glass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f5d3c8"/><stop offset="0.5" stop-color="#e9a99a"/><stop offset="1" stop-color="#c97f6f"/></linearGradient>
</defs>
<rect width="${w}" height="${h}" fill="url(#wall)"/>
<rect width="${w}" height="${h}" fill="url(#light)"/>
<rect x="${Math.round(w * 0.68)}" y="${Math.round(h * 0.08)}" width="${Math.round(w * 0.22)}" height="${Math.round(h * 0.34)}" rx="8" fill="#ffffff" fill-opacity="0.35"/>
<rect y="${table}" width="${w}" height="${h - table}" fill="url(#desk)"/>
<rect y="${table}" width="${w}" height="${Math.round(h * 0.012)}" fill="#a8846a"/>
<ellipse cx="${cx}" cy="${table + Math.round(h * 0.015)}" rx="${Math.round(w * 0.3)}" ry="${Math.round(h * 0.02)}" fill="#2b1f17" fill-opacity="0.35"/>
<rect x="${Math.round(cx - bottleW * 1.25)}" y="${table - bottleH}" width="${bottleW}" height="${bottleH}" rx="${Math.round(bottleW * 0.22)}" fill="url(#glass)"/>
<rect x="${Math.round(cx - bottleW * 1.25 + bottleW * 0.3)}" y="${table - bottleH - Math.round(h * 0.05)}" width="${Math.round(bottleW * 0.4)}" height="${Math.round(h * 0.055)}" rx="6" fill="#3d3a3a"/>
<rect x="${Math.round(cx - bottleW * 1.1)}" y="${table - Math.round(bottleH * 0.62)}" width="${Math.round(bottleW * 0.7)}" height="${Math.round(bottleH * 0.28)}" rx="6" fill="#ffffff" fill-opacity="0.85"/>
<rect x="${Math.round(cx + w * 0.02)}" y="${table - boxH}" width="${boxW}" height="${boxH}" rx="6" fill="#f4efe9"/>
<rect x="${Math.round(cx + w * 0.02)}" y="${table - boxH}" width="${boxW}" height="${Math.round(boxH * 0.22)}" rx="6" fill="#e0574f"/>
<circle cx="${Math.round(w * 0.16)}" cy="${Math.round(table + (h - table) * 0.55)}" r="${Math.round(w * 0.06)}" fill="#3f6b4f" fill-opacity="0.55"/>
</svg>`
  return { svg, width: w, height: h }
}

export function logoSampleDataUrl(aspect: LogoSampleAspect): string {
  return `data:image/svg+xml;base64,${Buffer.from(logoSampleSvg(aspect).svg).toString("base64")}`
}

export type LogoPreviewResult = {
  /** JPEG for display */
  buffer: Buffer
  width: number
  height: number
  /** size the logo was composited at (the base image's own size) */
  baseWidth: number
  baseHeight: number
}

const PREVIEW_MAX_EDGE = 1600
const PREVIEW_MAX_INPUT_PIXELS = 50_000_000

/**
 * Composite `logo` on `base` exactly like the export (master pixels, same overlay code), then downscale for display.
 * `base` is a sample SVG or a user test image (any format sharp reads).
 */
export async function renderLogoPreview(input: {
  base: Buffer
  logo: Buffer
  placement: LogoPlacement
  maxEdge?: number
}): Promise<LogoPreviewResult> {
  const { data, info } = await sharp(input.base, {
    limitInputPixels: PREVIEW_MAX_INPUT_PIXELS,
  })
    .rotate()
    .toColorspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const overlay = await prepareLogoOverlay(
    { png: input.logo, placement: input.placement },
    info.width,
    info.height
  )
  let img = sharp(data, {
    raw: { width: info.width, height: info.height, channels: info.channels },
  })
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
  // composite first at full size, then scale: sharp applies resize before composite in one pipeline
  const composed = await img.png({ compressionLevel: 1 }).toBuffer()
  const maxEdge = input.maxEdge ?? PREVIEW_MAX_EDGE
  const out = await sharp(composed)
    .resize(maxEdge, maxEdge, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer({ resolveWithObject: true })
  return {
    buffer: out.data,
    width: out.info.width,
    height: out.info.height,
    baseWidth: info.width,
    baseHeight: info.height,
  }
}
