// MaskPainter interaction logic: coordinates, zoom/pinch, brush sizes, undo/redo history, gesture state machine.
// (No DOM test environment in this repo: the canvas component is verified with Playwright; its logic lives here.)
import { describe, expect, it } from "vitest"

import {
  appendPoint,
  BRUSH_MAX,
  BRUSH_MIN,
  effectiveTool,
  brushPx,
  canRedo,
  canUndo,
  clampView,
  emptyHistory,
  fitView,
  historyLooksEmpty,
  HISTORY_LIMIT,
  MAX_ZOOM,
  nextGesture,
  pinchView,
  PROXY_MAX_EDGE,
  PROXY_MAX_PIXELS,
  proxyScale,
  proxySize,
  pushAction,
  redo,
  replayPlan,
  startPinch,
  toImage,
  toStage,
  undo,
  wheelBrush,
  zoomAt,
  type GestureState,
  type Stroke,
} from "./mask-math"

const image = { width: 2000, height: 1000 }
const stage = { width: 400, height: 400 }
const stroke = (mode: "paint" | "erase" = "paint"): Stroke => ({
  kind: "stroke",
  mode,
  size: 10,
  points: [{ x: 1, y: 1 }],
})

describe("view transform", () => {
  it("fit centres the image and maps corners both ways", () => {
    const v = fitView(image, stage)
    expect(v.scale).toBeCloseTo(0.2)
    expect(v.x).toBeCloseTo(0)
    expect(v.y).toBeCloseTo(100)
    const p = toImage({ x: 200, y: 200 }, v)
    expect(p).toEqual({ x: 1000, y: 500 })
    expect(toStage(p, v)).toEqual({ x: 200, y: 200 })
  })

  it("zoomAt keeps the anchor point fixed and clamps to 1x..8x of fit", () => {
    const fit = fitView(image, stage)
    const anchor = { x: 300, y: 200 }
    const before = toImage(anchor, fit)
    const z = zoomAt(fit, anchor, fit.scale * 3, fit, image, stage)
    expect(z.scale).toBeCloseTo(fit.scale * 3)
    const after = toImage(anchor, z)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
    expect(
      zoomAt(fit, anchor, fit.scale * 100, fit, image, stage).scale
    ).toBeCloseTo(fit.scale * MAX_ZOOM)
    expect(zoomAt(z, anchor, 0.0001, fit, image, stage)).toEqual(fit)
  })

  it("clampView never leaves a gap at the edges when zoomed in", () => {
    const v = clampView({ scale: 1, x: 50, y: 50 }, image, stage)
    expect(v.x).toBe(0)
    expect(v.y).toBe(0)
    const far = clampView({ scale: 1, x: -99999, y: -99999 }, image, stage)
    expect(far.x).toBe(stage.width - image.width)
    expect(far.y).toBe(stage.height - image.height)
  })

  it("pinch: spreading two fingers zooms in around their midpoint; moving them pans", () => {
    const fit = fitView(image, stage)
    const a = { x: 150, y: 200 }
    const b = { x: 250, y: 200 }
    const start = startPinch(a, b, fit)
    const zoomed = pinchView(
      start,
      { x: 100, y: 200 },
      { x: 300, y: 200 },
      fit,
      image,
      stage
    )
    expect(zoomed.scale).toBeCloseTo(fit.scale * 2)
    const mid = toImage({ x: 200, y: 200 }, zoomed)
    expect(mid.x).toBeCloseTo(start.anchor.x)
    expect(mid.y).toBeCloseTo(start.anchor.y)
    const panned = pinchView(
      start,
      { x: 80, y: 200 },
      { x: 280, y: 200 },
      fit,
      image,
      stage
    )
    expect(panned.x).toBeCloseTo(zoomed.x - 20)
  })
})

describe("brush", () => {
  it("is relative to the shorter edge and clamped", () => {
    expect(brushPx(0.05, image)).toBe(50)
    expect(brushPx(5, image)).toBe(200)
    expect(brushPx(0, { width: 10, height: 10 })).toBe(2)
  })
  it("appendPoint drops points that are too close", () => {
    const pts = appendPoint([{ x: 0, y: 0 }], { x: 0.5, y: 0 }, 1)
    expect(pts).toHaveLength(1)
    expect(appendPoint(pts, { x: 3, y: 0 }, 1)).toHaveLength(2)
  })
})

describe("keyboard / wheel shortcuts", () => {
  it("Shift + wheel grows the brush when scrolling up and shrinks it down", () => {
    expect(wheelBrush(0.05, -100)).toBeGreaterThan(0.05)
    expect(wheelBrush(0.05, 100)).toBeLessThan(0.05)
    expect(wheelBrush(0.05, 0)).toBe(0.05)
  })
  it("keeps the brush within its limits", () => {
    expect(wheelBrush(0.19, -5000)).toBe(BRUSH_MAX)
    expect(wheelBrush(0.02, 5000)).toBe(BRUSH_MIN)
  })
  it("Space pans, Alt erases, Space wins over Alt", () => {
    const none = { space: false, alt: false }
    expect(effectiveTool("paint", none)).toBe("paint")
    expect(effectiveTool("pan", none)).toBe("pan")
    expect(effectiveTool("paint", { space: false, alt: true })).toBe("erase")
    expect(effectiveTool("paint", { space: true, alt: false })).toBe("pan")
    expect(effectiveTool("erase", { space: true, alt: true })).toBe("pan")
  })
})

describe("history", () => {
  it("undo / redo, new action clears redo", () => {
    let h = emptyHistory()
    expect(canUndo(h)).toBe(false)
    h = pushAction(h, stroke())
    h = pushAction(h, stroke("erase"))
    h = undo(h)
    expect(h.actions).toHaveLength(1)
    expect(canRedo(h)).toBe(true)
    h = redo(h)
    expect(h.actions).toHaveLength(2)
    h = undo(h)
    h = pushAction(h, stroke())
    expect(canRedo(h)).toBe(false)
  })

  it("only the last 30 actions can be undone", () => {
    let h = emptyHistory()
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) h = pushAction(h, stroke())
    let undos = 0
    while (canUndo(h)) {
      h = undo(h)
      undos++
    }
    expect(undos).toBe(HISTORY_LIMIT)
    expect(h.actions).toHaveLength(5)
  })

  it("clear is undoable and wipes the base layer in the replay", () => {
    let h = pushAction(emptyHistory(), stroke())
    h = pushAction(h, { kind: "clear" })
    expect(replayPlan(h)).toEqual({ useBase: false, actions: [] })
    expect(historyLooksEmpty(h, true)).toBe(true)
    h = undo(h)
    expect(replayPlan(h).useBase).toBe(true)
    expect(replayPlan(h).actions).toHaveLength(1)
  })

  it("empty detection: erase-only or nothing = empty; a restored base counts as painted", () => {
    expect(historyLooksEmpty(emptyHistory(), false)).toBe(true)
    expect(historyLooksEmpty(emptyHistory(), true)).toBe(false)
    expect(
      historyLooksEmpty(pushAction(emptyHistory(), stroke("erase")), false)
    ).toBe(true)
    expect(historyLooksEmpty(pushAction(emptyHistory(), stroke()), false)).toBe(
      false
    )
  })
})

describe("gesture state machine", () => {
  const idle: GestureState = { kind: "idle" }

  it("one finger draws, lifting commits the stroke", () => {
    const d = nextGesture(idle, {
      type: "down",
      pointerId: 1,
      pointers: 1,
      pan: false,
    })
    expect(d.state).toEqual({ kind: "drawing", pointerId: 1 })
    const u = nextGesture(d.state, { type: "up", pointerId: 1, pointers: 0 })
    expect(u).toEqual({ state: idle, commitStroke: true })
  })

  it("a second finger turns drawing into a pinch and aborts the stroke", () => {
    const d = nextGesture(idle, {
      type: "down",
      pointerId: 1,
      pointers: 1,
      pan: false,
    }).state
    const p = nextGesture(d, {
      type: "down",
      pointerId: 2,
      pointers: 2,
      pan: false,
    })
    expect(p).toEqual({
      state: { kind: "pinching", ids: [1, 2] },
      abortStroke: true,
    })
    // lifting one finger does not start drawing with the other
    const one = nextGesture(p.state, { type: "up", pointerId: 2, pointers: 1 })
    expect(one.state).toEqual({ kind: "settling" })
    expect(one.commitStroke).toBeUndefined()
    const again = nextGesture(one.state, {
      type: "down",
      pointerId: 3,
      pointers: 2,
      pan: false,
    })
    expect(again.state.kind).toBe("settling")
    const done = nextGesture(
      nextGesture(again.state, { type: "up", pointerId: 3, pointers: 1 }).state,
      { type: "up", pointerId: 1, pointers: 0 }
    )
    expect(done.state).toEqual(idle)
  })

  it("hand tool pans with one pointer", () => {
    const s = nextGesture(idle, {
      type: "down",
      pointerId: 7,
      pointers: 1,
      pan: true,
    })
    expect(s.state).toEqual({ kind: "panning", pointerId: 7 })
    expect(
      nextGesture(s.state, { type: "up", pointerId: 7, pointers: 0 })
    ).toEqual({ state: idle })
  })
})

describe("proxy canvas size", () => {
  it("keeps normal photos at full resolution", () => {
    expect(proxyScale({ width: 2048, height: 1536 })).toBe(1)
    expect(proxySize({ width: 3000, height: 4000 })).toEqual({
      scale: 1,
      width: 3000,
      height: 4000,
    })
  })

  it("caps the long edge", () => {
    const s = proxySize({ width: 8192, height: 1024 })
    expect(s.width).toBeLessThanOrEqual(PROXY_MAX_EDGE)
    expect(s.width).toBe(4096)
    expect(s.height).toBe(512)
  })

  it("caps the pixel count", () => {
    const s = proxySize({ width: 4096, height: 4096 })
    expect(s.width * s.height).toBeLessThanOrEqual(PROXY_MAX_PIXELS)
    expect(s.width).toBe(s.height)
    const big = proxySize({ width: 8192, height: 8192 })
    expect(big.width * big.height).toBeLessThanOrEqual(PROXY_MAX_PIXELS)
    expect(Math.max(big.width, big.height)).toBeLessThanOrEqual(PROXY_MAX_EDGE)
  })

  it("survives degenerate sizes", () => {
    expect(proxySize({ width: 0, height: 0 })).toEqual({
      scale: 1,
      width: 1,
      height: 1,
    })
  })
})
