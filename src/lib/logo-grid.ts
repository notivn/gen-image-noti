// 6x6 logo grid geometry shared by the logo preview UI (client) and the sharp
// compositor (server). Pure: no DOM, no Node API, no sharp.
import { z } from "zod"

export const LOGO_GRID_SIZE = 6

export const logoPlacementSchema = z.object({
  /** Grid row 0..5, 0 = top. */
  row: z
    .number()
    .int()
    .min(0)
    .max(LOGO_GRID_SIZE - 1),
  /** Grid column 0..5, 0 = left. */
  col: z
    .number()
    .int()
    .min(0)
    .max(LOGO_GRID_SIZE - 1),
  /** Multiplies the logo alpha channel. */
  opacity: z.number().min(0).max(1),
  /** Max logo width as a fraction of the cell width. */
  scale: z.number().min(0.1).max(1),
  /** Inner margin as a fraction of the cell size, on each side. */
  padding: z.number().min(0).max(0.4),
})

export type LogoPlacement = z.infer<typeof logoPlacementSchema>

/** "Tạm dùng" defaults: bottom-right cell, 80% of the cell width. */
export const DEFAULT_LOGO_PLACEMENT: LogoPlacement = {
  row: LOGO_GRID_SIZE - 1,
  col: LOGO_GRID_SIZE - 1,
  opacity: 1,
  scale: 0.8,
  padding: 0.1,
}

export type LogoRectInput = {
  row: number
  col: number
  scale: number
  padding: number
  /** Intrinsic logo size; only the aspect ratio matters. */
  logoW: number
  logoH: number
}

export type Rect = { left: number; top: number; width: number; height: number }

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

/** Integer pixel bounds of a grid cell (cells tile the image exactly). */
export function gridCellRect(
  imageW: number,
  imageH: number,
  row: number,
  col: number
): Rect {
  const r = Math.round(clamp(row, 0, LOGO_GRID_SIZE - 1))
  const c = Math.round(clamp(col, 0, LOGO_GRID_SIZE - 1))
  const x0 = Math.round((c * imageW) / LOGO_GRID_SIZE)
  const x1 = Math.round(((c + 1) * imageW) / LOGO_GRID_SIZE)
  const y0 = Math.round((r * imageH) / LOGO_GRID_SIZE)
  const y1 = Math.round(((r + 1) * imageH) / LOGO_GRID_SIZE)
  return { left: x0, top: y0, width: x1 - x0, height: y1 - y0 }
}

/**
 * Integer rect where the logo goes: centered in its cell, aspect ratio kept,
 * width <= scale * cellWidth, and always inside the padded cell (so never
 * outside the cell nor the image). Width/height are at least 1 px.
 */
export function computeLogoRect(
  imageW: number,
  imageH: number,
  cfg: LogoRectInput
): Rect {
  const cell = gridCellRect(imageW, imageH, cfg.row, cfg.col)
  const padding = clamp(cfg.padding, 0, 0.4)
  const scale = clamp(cfg.scale, 0.1, 1)
  const innerW = cell.width * (1 - 2 * padding)
  const innerH = cell.height * (1 - 2 * padding)
  const maxW = Math.min(innerW, cell.width * scale)
  const maxH = innerH
  const aspect =
    cfg.logoW > 0 && cfg.logoH > 0 && Number.isFinite(cfg.logoW / cfg.logoH)
      ? cfg.logoW / cfg.logoH
      : 1

  let width = maxW
  let height = width / aspect
  if (height > maxH) {
    height = maxH
    width = height * aspect
  }
  width = Math.max(1, Math.min(cell.width, Math.floor(width)))
  height = Math.max(1, Math.min(cell.height, Math.floor(height)))

  const left = cell.left + Math.floor((cell.width - width) / 2)
  const top = cell.top + Math.floor((cell.height - height) / 2)
  return { left, top, width, height }
}
