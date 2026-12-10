// Tests for the logo geometry shared by UI preview and sharp: 6x6 cells (legacy presets) and free placement.
import { describe, expect, it } from "vitest"

import {
  DEFAULT_LOGO_PLACEMENT,
  LOGO_GRID_SIZE,
  LOGO_SNAP_STOPS,
  alignedCenter,
  cellCenter,
  computeLogoRect,
  gridCellRect,
  logoCenter,
  logoPlacementSchema,
  nearestCell,
  placementFromPresetRow,
  positionArea,
  snapToStops,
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
      { ...DEFAULT_LOGO_PLACEMENT, x: 1.2, y: 0.5 },
      { ...DEFAULT_LOGO_PLACEMENT, x: 0.5, y: -0.1 },
    ]
    for (const value of bad) {
      expect(logoPlacementSchema.safeParse(value).success).toBe(false)
    }
  })
})

describe("free placement", () => {
  const logo = { scale: 0.8, padding: 0.1, logoW: 400, logoH: 100 }

  it("same size as the cell mode, wherever the logo goes", () => {
    for (const [, w, h] of SIZES) {
      const cell = computeLogoRect(w, h, { row: 2, col: 2, ...logo })
      for (const [x, y] of [
        [0.5, 0.5],
        [1 / 3, 0.25],
        [0.02, 0.98],
      ] as const) {
        const free = computeLogoRect(w, h, { row: 2, col: 2, x, y, ...logo })
        expect(Math.abs(free.width - cell.width)).toBeLessThanOrEqual(1)
        expect(Math.abs(free.height - cell.height)).toBeLessThanOrEqual(1)
      }
    }
  })

  it("centers the logo on (x, y): middle of the image, between two cells", () => {
    const mid = computeLogoRect(1200, 1500, {
      row: 0,
      col: 0,
      x: 0.5,
      y: 0.5,
      ...logo,
    })
    expect(Math.abs(mid.left + mid.width / 2 - 600)).toBeLessThanOrEqual(1)
    expect(Math.abs(mid.top + mid.height / 2 - 750)).toBeLessThanOrEqual(1)
    // the line between columns 1 and 2 is x = 2/6
    const between = computeLogoRect(1200, 1500, {
      row: 0,
      col: 0,
      x: 2 / 6,
      y: 0.5,
      ...logo,
    })
    expect(
      Math.abs(between.left + between.width / 2 - 400)
    ).toBeLessThanOrEqual(1)
  })

  it("never leaves the image (slid back inside at the edges)", () => {
    for (const [, w, h] of SIZES) {
      for (const [x, y] of [
        [0, 0],
        [1, 1],
        [0, 1],
        [1, 0],
      ] as const) {
        const r = computeLogoRect(w, h, { row: 0, col: 0, x, y, ...logo })
        expect(r.left).toBeGreaterThanOrEqual(0)
        expect(r.top).toBeGreaterThanOrEqual(0)
        expect(r.left + r.width).toBeLessThanOrEqual(w)
        expect(r.top + r.height).toBeLessThanOrEqual(h)
      }
    }
    const tl = computeLogoRect(1000, 1000, {
      row: 5,
      col: 5,
      x: 0,
      y: 0,
      ...logo,
    })
    expect([tl.left, tl.top]).toEqual([0, 0])
  })

  it("ignores a half free center (x without y) and uses the cell", () => {
    const cell = computeLogoRect(1000, 1000, { row: 1, col: 4, ...logo })
    expect(
      computeLogoRect(1000, 1000, { row: 1, col: 4, x: 0.1, y: null, ...logo })
    ).toEqual(cell)
  })

  it("cell helpers: center, nearest cell, logoCenter fallback", () => {
    expect(cellCenter(5, 5)).toEqual({ x: 11 / 12, y: 11 / 12 })
    expect(nearestCell(0.5, 0.999)).toEqual({ row: 5, col: 3 })
    expect(nearestCell(0, 0)).toEqual({ row: 0, col: 0 })
    expect(nearestCell(1, 1)).toEqual({ row: 5, col: 5 })
    expect(logoCenter({ row: 0, col: 1 })).toEqual({ x: 1.5 / 6, y: 0.5 / 6 })
    expect(logoCenter({ row: 0, col: 1, x: 0.3, y: 0.7 })).toEqual({
      x: 0.3,
      y: 0.7,
    })
  })

  it("snaps to cell centers, grid lines and the middle within the threshold", () => {
    expect(LOGO_SNAP_STOPS).toHaveLength(11)
    expect(LOGO_SNAP_STOPS).toContain(0.5)
    expect(snapToStops(0.505)).toEqual({ value: 0.5, stop: 0.5 })
    expect(snapToStops(1 / 3 + 0.005).stop).toBeCloseTo(1 / 3)
    expect(snapToStops(0.46)).toEqual({ value: 0.46, stop: null })
  })

  it("quick align: edge + margin, or the middle", () => {
    expect(alignedCenter("center", 1000, 100, 20)).toBe(0.5)
    expect(alignedCenter("start", 1000, 100, 20)).toBeCloseTo(0.07)
    expect(alignedCenter("end", 1000, 100, 20)).toBeCloseTo(0.93)
  })

  it("position in words (thirds)", () => {
    expect(positionArea(0.5, 0.5)).toEqual({ v: "middle", h: "center" })
    expect(positionArea(0.9, 0.95)).toEqual({ v: "bottom", h: "right" })
    expect(positionArea(0.1, 0.1)).toEqual({ v: "top", h: "left" })
  })

  it("preset row mapping: legacy rows stay in their cell, new rows keep x / y", () => {
    const base = {
      cellRow: 5,
      cellCol: 5,
      opacity: "0.9",
      scale: "0.8",
      padding: "0.5",
    }
    const legacy = placementFromPresetRow({ ...base, posX: null, posY: null })
    expect(legacy).toEqual({
      row: 5,
      col: 5,
      opacity: 0.9,
      scale: 0.8,
      padding: 0.4,
    })
    expect(
      placementFromPresetRow({ ...base, posX: "0.5", posY: 0.1 })
    ).toMatchObject({
      x: 0.5,
      y: 0.1,
    })
  })
})
