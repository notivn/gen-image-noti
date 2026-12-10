// Prepares a logo overlay for sharp `composite`: rasterize (SVG at target
// size), resize into the rect from computeLogoRect (free center or 6x6 cell), multiply alpha by
// opacity. The logo is always composited on master pixels, never on a JPG.
import sharp, { type Metadata } from "sharp"

import { computeLogoRect, type LogoPlacement, type Rect } from "@/lib/logo-grid"

import { ImagePipelineError } from "./errors"

export type LogoInput = {
  /** Logo bytes (PNG with alpha preferred; SVG/WebP/JPEG accepted). */
  png: Buffer
  placement: LogoPlacement
}

export type LogoOverlay = {
  input: Buffer
  raw: { width: number; height: number; channels: 4 }
  left: number
  top: number
  rect: Rect
}

const LOGO_MAX_PIXELS = 50_000_000

/** Returns null when opacity is 0 (nothing to draw). */
export async function prepareLogoOverlay(
  logo: LogoInput,
  imageW: number,
  imageH: number
): Promise<LogoOverlay | null> {
  const { placement } = logo
  const opacity = Math.min(1, Math.max(0, placement.opacity))
  if (opacity === 0) return null

  let meta: Metadata
  try {
    meta = await sharp(logo.png, {
      limitInputPixels: LOGO_MAX_PIXELS,
    }).metadata()
  } catch (err) {
    throw new ImagePipelineError("invalid_logo", "cannot read logo image", err)
  }
  const logoW = meta.width ?? 0
  const logoH = meta.height ?? 0
  if (logoW <= 0 || logoH <= 0) {
    throw new ImagePipelineError("invalid_logo", "logo has no dimensions")
  }

  const rect = computeLogoRect(imageW, imageH, {
    row: placement.row,
    col: placement.col,
    x: placement.x,
    y: placement.y,
    scale: placement.scale,
    padding: placement.padding,
    logoW,
    logoH,
  })

  // SVG: rasterize at the target size instead of upscaling a 72 dpi bitmap.
  const density =
    meta.format === "svg"
      ? Math.min(2400, Math.max(1, (72 * rect.width) / logoW))
      : undefined

  let data: Buffer
  try {
    data = await sharp(logo.png, {
      limitInputPixels: LOGO_MAX_PIXELS,
      ...(density ? { density } : {}),
    })
      .rotate()
      .toColorspace("srgb")
      .resize(rect.width, rect.height, { fit: "fill" })
      .ensureAlpha()
      .raw()
      .toBuffer()
  } catch (err) {
    throw new ImagePipelineError("invalid_logo", "cannot rasterize logo", err)
  }
  if (data.length !== rect.width * rect.height * 4) {
    throw new ImagePipelineError("invalid_logo", "unexpected logo raw size")
  }

  if (opacity < 1) {
    for (let i = 3; i < data.length; i += 4) {
      data[i] = Math.round((data[i] ?? 0) * opacity)
    }
  }

  return {
    input: data,
    raw: { width: rect.width, height: rect.height, channels: 4 },
    left: rect.left,
    top: rect.top,
    rect,
  }
}
