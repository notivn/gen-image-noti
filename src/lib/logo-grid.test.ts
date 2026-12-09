// Tests for the 6x6 logo grid geometry shared by UI preview and sharp.
import { describe, expect, it } from "vitest"

import {
  DEFAULT_LOGO_PLACEMENT,
  LOGO_GRID_SIZE,
  computeLogoRect,
  gridCellRect,
  logoPlacementSchema,
  type Rect,
} from "./logo-grid"

const SIZES: Array<[string, number, number]> = [
  ["1:1", 1024, 1024],
  ["4:5", 1080, 1350],
  ["9:16", 1152, 2048],
]
const CELLS: Array<[number, number]> = [
  [0, 0],
  [5, 5],
  [2, 3],
]
const LOGOS: Array<[string, number, number]> = [
  ["wide", 400, 100],
  ["square", 256, 256],
  ["tall", 100, 300],
]

function inside(inner: Rect, outer: Rect): boolean {
  return (
    inner.left >= outer.left &&
    inner.top >= outer.top &&
    inner.left + inner.width <= outer.left + outer.width &&
    inner.top + inner.height <= outer.top + outer.height
  )
}

describe("gridCellRect", () => {
  it("cells tile the image exactly (no gaps, no overlap)", () => {
    for (const [, w, h] of SIZES) {
      let area = 0
      for (let r = 0; r < LOGO_GRID_SIZE; r++) {
        for (let c = 0; c < LOGO_GRID_SIZE; c++) {
          const cell = gridCellRect(w, h, r, c)
          area += cell.width * cell.height
          if (c > 0) {
            const prev = gridCellRect(w, h, r, c - 1)
            expect(cell.left).toBe(prev.left + prev.width)
          }
        }
      }
      expect(area).toBe(w * h)
    }
  })

  it("(0,0) is top-left and (5,5) is bottom-right", () => {
    const tl = gridCellRect(1080, 1350, 0, 0)
    expect(tl.left).toBe(0)
    expect(tl.top).toBe(0)
    const br = gridCellRect(1080, 1350, 5, 5)
    expect(br.left + br.width).toBe(1080)
    expect(br.top + br.height).toBe(1350)
  })
})

describe("computeLogoRect", () => {
  for (const [ratio, w, h] of SIZES) {
    for (const [row, col] of CELLS) {
      for (const [kind, lw, lh] of LOGOS) {
        it(`${ratio} cell (${row},${col}) ${kind} logo: inside the padded cell, centered, ratio kept`, () => {
          const cfg = {
            row,
            col,
            scale: 0.8,
            padding: 0.1,
            logoW: lw,
            logoH: lh,
          }
          const rect = computeLogoRect(w, h, cfg)
          const cell = gridCellRect(w, h, row, col)

          expect(inside(rect, cell)).toBe(true)
          expect(inside(rect, { left: 0, top: 0, width: w, height: h })).toBe(
            true
          )
          // Respect padding (allow 1 px rounding).
          expect(rect.left - cell.left).toBeGreaterThanOrEqual(
            cell.width * 0.1 - 1
          )
          expect(rect.top - cell.top).toBeGreaterThanOrEqual(
            cell.height * 0.1 - 1
          )
          // Width never above scale * cell width.
          expect(rect.width).toBeLessThanOrEqual(Math.ceil(cell.width * 0.8))
          // Centered (within 1 px).
          const dx =
            rect.left -
            cell.left -
            (cell.left + cell.width - rect.left - rect.width)
          const dy =
            rect.top -
            cell.top -
            (cell.top + cell.height - rect.top - rect.height)
          expect(Math.abs(dx)).toBeLessThanOrEqual(1)
          expect(Math.abs(dy)).toBeLessThanOrEqual(1)
          // Aspect ratio kept within rounding.
          expect(Math.abs(rect.width / rect.height - lw / lh)).toBeLessThan(
            (lw / lh) * 0.05 + 0.02
          )
        })
      }
    }
  }

  it("a wide logo is limited by scale, a tall logo by the padded height", () => {
    const wide = computeLogoRect(1200, 1200, {
      row: 0,
      col: 0,
      scale: 0.5,
      padding: 0,
      logoW: 400,
      logoH: 100,
    })
    expect(wide.width).toBe(100) // 0.5 * 200
    expect(wide.height).toBe(25)
    const tall = computeLogoRect(1200, 1200, {
      row: 0,
      col: 0,
      scale: 1,
      padding: 0.25,
      logoW: 100,
      logoH: 1000,
    })
    expect(tall.height).toBe(100) // 200 * (1 - 0.5)
    expect(tall.width).toBe(10)
  })

  it("clamps out-of-range config instead of escaping the image", () => {
    const rect = computeLogoRect(600, 600, {
      row: 9,
      col: -3,
      scale: 5,
      padding: 2,
      logoW: 0,
      logoH: 0,
    })
    const cell = gridCellRect(600, 600, 5, 0)
    expect(inside(rect, cell)).toBe(true)
    expect(rect.width).toBeGreaterThanOrEqual(1)
  })
})

describe("logoPlacementSchema", () => {
  it("accepts the default placement", () => {
    expect(logoPlacementSchema.parse(DEFAULT_LOGO_PLACEMENT)).toEqual(
      DEFAULT_LOGO_PLACEMENT
    )
  })

  it("rejects out-of-range values", () => {
    const bad = [
      { ...DEFAULT_LOGO_PLACEMENT, row: 6 },
      { ...DEFAULT_LOGO_PLACEMENT, col: -1 },
      { ...DEFAULT_LOGO_PLACEMENT, row: 1.5 },
      { ...DEFAULT_LOGO_PLACEMENT, opacity: 1.2 },
      { ...DEFAULT_LOGO_PLACEMENT, scale: 0.05 },
      { ...DEFAULT_LOGO_PLACEMENT, padding: 0.5 },
    ]
    for (const value of bad) {
      expect(logoPlacementSchema.safeParse(value).success).toBe(false)
    }
  })
})
