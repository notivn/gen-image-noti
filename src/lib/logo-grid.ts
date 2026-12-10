// Logo placement geometry shared by the logo preview UI (client) and the sharp
// compositor (server). Pure: no DOM, no Node API, no sharp.
//
// Size: always measured against a 6x6 grid cell (scale / padding of the cell),
// so a logo keeps its size wherever it goes. Position: free - `x` / `y` are the
// logo CENTER as a fraction of the image (0 = left / top, 1 = right / bottom);
// the logo is clamped so it never leaves the image. Presets saved before free
// placement have no x / y: the logo is then centered in cell (row, col), as it
// always was. `row` / `col` stay stored as the nearest cell (labels, fallback).
import { z } from "zod"

export const LOGO_GRID_SIZE = 6

const unit = z.number().min(0).max(1)

export const logoPlacementSchema = z.object({
  /** Grid row 0..5, 0 = top (nearest cell when x / y are set). */
  row: z
    .number()
    .int()
    .min(0)
    .max(LOGO_GRID_SIZE - 1),
  /** Grid column 0..5, 0 = left (nearest cell when x / y are set). */
  col: z
    .number()
    .int()
    .min(0)
    .max(LOGO_GRID_SIZE - 1),
  /** Logo center, fraction of the image width; null / absent = center of the cell. */
  x: unit.nullable().optional(),
  /** Logo center, fraction of the image height; null / absent = center of the cell. */
  y: unit.nullable().optional(),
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

/**
 * A logo_presets row (numeric columns may arrive as strings) -> placement accepted by the pipeline. The DB allows
 * padding up to 0.5, the grid caps it at 0.4. No pos_x / pos_y (presets saved before free placement) = cell center.
 */
export function placementFromPresetRow(p: {
  cellRow: number
  cellCol: number
  posX?: number | string | null
  posY?: number | string | null
  opacity: number | string
  scale: number | string
  padding: number | string
}): LogoPlacement {
  const free =
    p.posX !== null &&
    p.posX !== undefined &&
    p.posY !== null &&
    p.posY !== undefined
  return logoPlacementSchema.parse({
    row: p.cellRow,
    col: p.cellCol,
    ...(free
      ? { x: clamp(Number(p.posX), 0, 1), y: clamp(Number(p.posY), 0, 1) }
      : {}),
    opacity: clamp(Number(p.opacity), 0, 1),
    scale: clamp(Number(p.scale), 0.1, 1),
    padding: clamp(Number(p.padding), 0, 0.4),
  })
}

export type LogoRectInput = {
  row: number
  col: number
  /** free center (fraction of the image); both needed, otherwise the cell center is used */
  x?: number | null
  y?: number | null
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

function isUnit(v: number | null | undefined): v is number {
  return typeof v === "number" && Number.isFinite(v)
}

/** True when the placement uses a free center instead of a cell. */
export function hasFreeCenter(p: {
  x?: number | null
  y?: number | null
}): boolean {
  return isUnit(p.x) && isUnit(p.y)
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

/** Center of a cell as fractions of the image. */
export function cellCenter(row: number, col: number): { x: number; y: number } {
  return {
    x: (clamp(col, 0, LOGO_GRID_SIZE - 1) + 0.5) / LOGO_GRID_SIZE,
    y: (clamp(row, 0, LOGO_GRID_SIZE - 1) + 0.5) / LOGO_GRID_SIZE,
  }
}

/** Cell that contains a point (fractions of the image). */
export function nearestCell(
  x: number,
  y: number
): { row: number; col: number } {
  const idx = (v: number) =>
    Math.min(
      LOGO_GRID_SIZE - 1,
      Math.max(0, Math.floor(clamp(v, 0, 1) * LOGO_GRID_SIZE))
    )
  return { row: idx(y), col: idx(x) }
}

/** Where the logo center is meant to be (free center, else the cell center). */
export function logoCenter(p: {
  row: number
  col: number
  x?: number | null
  y?: number | null
}): { x: number; y: number } {
  return hasFreeCenter(p)
    ? { x: clamp(p.x!, 0, 1), y: clamp(p.y!, 0, 1) }
    : cellCenter(p.row, p.col)
}

/**
 * Integer rect where the logo goes, aspect ratio kept, width <= scale * cell width, height <= padded cell height,
 * never outside the image. Cell mode (no x / y): centered in its cell and inside the padded cell (legacy presets).
 * Free mode: centered on (x, y), slid back inside the image when it would overflow an edge.
 */
export function computeLogoRect(
  imageW: number,
  imageH: number,
  cfg: LogoRectInput
): Rect {
  const free = hasFreeCenter(cfg)
  const cell = free
    ? {
        left: 0,
        top: 0,
        width: imageW / LOGO_GRID_SIZE,
        height: imageH / LOGO_GRID_SIZE,
      }
    : gridCellRect(imageW, imageH, cfg.row, cfg.col)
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
  width = Math.max(1, Math.min(Math.floor(cell.width), Math.floor(width)))
  height = Math.max(1, Math.min(Math.floor(cell.height), Math.floor(height)))

  if (free) {
    const left = Math.round(clamp(cfg.x!, 0, 1) * imageW - width / 2)
    const top = Math.round(clamp(cfg.y!, 0, 1) * imageH - height / 2)
    return {
      left: clamp(left, 0, Math.max(0, imageW - width)),
      top: clamp(top, 0, Math.max(0, imageH - height)),
      width,
      height,
    }
  }
  const left = cell.left + Math.floor((cell.width - width) / 2)
  const top = cell.top + Math.floor((cell.height - height) / 2)
  return { left, top, width, height }
}

/**
 * Snap stops on each axis (fractions of the image): every cell center and every grid line, which includes the
 * middle of the image (0.5) and "between two cells".
 */
export const LOGO_SNAP_STOPS: readonly number[] = Array.from(
  { length: LOGO_GRID_SIZE * 2 - 1 },
  (_, i) => (i + 1) / (LOGO_GRID_SIZE * 2)
)

/** Nearest stop within `threshold` (fraction of the image), else the value itself. */
export function snapToStops(
  value: number,
  threshold = 0.012,
  stops: readonly number[] = LOGO_SNAP_STOPS
): { value: number; stop: number | null } {
  let best: number | null = null
  for (const s of stops) {
    const d = Math.abs(s - value)
    if (d <= threshold && (best === null || d < Math.abs(best - value)))
      best = s
  }
  return best === null ? { value, stop: null } : { value: best, stop: best }
}

export type AxisAlign = "start" | "center" | "end"

/**
 * Center (fraction) that puts a logo of `size` px against the start / middle / end of an image `length` px long,
 * `margin` px away from the edge.
 */
export function alignedCenter(
  where: AxisAlign,
  length: number,
  size: number,
  margin: number
): number {
  if (length <= 0) return 0.5
  if (where === "center") return 0.5
  const half = size / 2 + Math.max(0, margin)
  const v = where === "start" ? half / length : 1 - half / length
  return clamp(v, 0, 1)
}

/** Rounds a fraction to 4 decimals (what the DB stores). */
export function roundUnit(v: number): number {
  return Math.round(clamp(v, 0, 1) * 10_000) / 10_000
}

/** Thirds of the image the logo center falls in (for a short label such as "Dưới phải"). */
export function positionArea(
  x: number,
  y: number
): {
  v: "top" | "middle" | "bottom"
  h: "left" | "center" | "right"
} {
  const third = <T>(v: number, a: T, b: T, c: T): T =>
    v < 1 / 3 - 1e-9 ? a : v > 2 / 3 + 1e-9 ? c : b
  return {
    v: third(y, "top", "middle", "bottom"),
    h: third(x, "left", "center", "right"),
  }
}
