// Pure logic of the MaskPainter (no DOM): view transform (fit, zoom around a point, pinch), screen <-> image
// coordinates, brush sizes, the stroke history (undo / redo, max 30 undo steps) and the gesture state machine
// (1 pointer = draw, 2 pointers = pinch zoom + pan, never both). Unit tested in mask-math.test.ts.

export interface Point {
  x: number
  y: number
}

/** image px -> stage px: screen = image * scale + (x, y) */
export interface View {
  scale: number
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

export const MIN_ZOOM = 1
export const MAX_ZOOM = 8
/** undo depth (ugc-compose.md) */
export const HISTORY_LIMIT = 30

/** View that shows the whole image centred in the stage (zoom 1 = fit). */
export function fitView(image: Size, stage: Size, padding = 0): View {
  const w = Math.max(1, stage.width - padding * 2)
  const h = Math.max(1, stage.height - padding * 2)
  const scale = Math.min(w / image.width, h / image.height)
  return {
    scale,
    x: (stage.width - image.width * scale) / 2,
    y: (stage.height - image.height * scale) / 2,
  }
}

export function toImage(p: Point, v: View): Point {
  return { x: (p.x - v.x) / v.scale, y: (p.y - v.y) / v.scale }
}

export function toStage(p: Point, v: View): Point {
  return { x: p.x * v.scale + v.x, y: p.y * v.scale + v.y }
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

/** Keep the image on screen: when it is smaller than the stage it stays centred, otherwise no empty gap at an edge. */
export function clampView(v: View, image: Size, stage: Size): View {
  const w = image.width * v.scale
  const h = image.height * v.scale
  const x =
    w <= stage.width ? (stage.width - w) / 2 : clamp(v.x, stage.width - w, 0)
  const y =
    h <= stage.height ? (stage.height - h) / 2 : clamp(v.y, stage.height - h, 0)
  return { scale: v.scale, x, y }
}

/** Zoom to `nextScale` keeping the image point under `anchor` (stage px) fixed. Zoom is relative to `fit`. */
export function zoomAt(
  v: View,
  anchor: Point,
  nextScale: number,
  fit: View,
  image: Size,
  stage: Size
): View {
  const scale = clamp(nextScale, fit.scale * MIN_ZOOM, fit.scale * MAX_ZOOM)
  const pt = toImage(anchor, v)
  return clampView(
    { scale, x: anchor.x - pt.x * scale, y: anchor.y - pt.y * scale },
    image,
    stage
  )
}

export interface PinchStart {
  view: View
  /** image point under the midpoint of the two fingers */
  anchor: Point
  distance: number
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

export function startPinch(a: Point, b: Point, view: View): PinchStart {
  return {
    view,
    anchor: toImage(midpoint(a, b), view),
    distance: Math.max(1, distance(a, b)),
  }
}

/** Two-finger pinch + pan: the image point first under the fingers' midpoint follows the midpoint. */
export function pinchView(
  start: PinchStart,
  a: Point,
  b: Point,
  fit: View,
  image: Size,
  stage: Size
): View {
  const scale = clamp(
    start.view.scale * (distance(a, b) / start.distance),
    fit.scale * MIN_ZOOM,
    fit.scale * MAX_ZOOM
  )
  const mid = midpoint(a, b)
  return clampView(
    {
      scale,
      x: mid.x - start.anchor.x * scale,
      y: mid.y - start.anchor.y * scale,
    },
    image,
    stage
  )
}

/** Brush presets as a fraction of the image's shorter edge (so they look the same on any photo size). */
export const BRUSH_PRESETS = { s: 0.025, m: 0.05, l: 0.1 } as const
export type BrushPreset = keyof typeof BRUSH_PRESETS
export const BRUSH_MIN = 0.01
export const BRUSH_MAX = 0.2

/** Brush diameter in image px. */
export function brushPx(fraction: number, image: Size): number {
  return Math.max(
    2,
    Math.round(
      clamp(fraction, BRUSH_MIN, BRUSH_MAX) *
        Math.min(image.width, image.height)
    )
  )
}

/** Shift + wheel: brush fraction scaled smoothly by the wheel delta (negative delta = bigger), clamped. */
export function wheelBrush(fraction: number, delta: number): number {
  return clamp(fraction * Math.exp(-delta * 0.002), BRUSH_MIN, BRUSH_MAX)
}

export type Tool = "paint" | "erase" | "pan"

/** Keys held on desktop: Space = temporary hand tool (wins), Alt = temporary eraser. */
export interface HeldKeys {
  space: boolean
  alt: boolean
}

/** The tool a new pointer-down uses: the picked tool, overridden while Space / Alt is held. */
export function effectiveTool(tool: Tool, held: HeldKeys): Tool {
  if (held.space) return "pan"
  if (held.alt) return "erase"
  return tool
}

export type StrokeMode = "paint" | "erase"

export interface Stroke {
  kind: "stroke"
  mode: StrokeMode
  /** diameter in image px */
  size: number
  points: Point[]
}

export interface ClearAction {
  kind: "clear"
}

export type MaskAction = Stroke | ClearAction

/**
 * Undo/redo list. Actions older than HISTORY_LIMIT become "committed" (still replayed, no longer undoable) so the
 * undo depth is bounded like the spec says; replay = base layer (unless cleared) + every action in order.
 */
export interface History {
  actions: MaskAction[]
  /** actions[0..committed) cannot be undone */
  committed: number
  redo: MaskAction[]
}

export function emptyHistory(actions: MaskAction[] = []): History {
  return {
    actions,
    committed: Math.max(0, actions.length - HISTORY_LIMIT),
    redo: [],
  }
}

export function pushAction(
  h: History,
  a: MaskAction,
  limit = HISTORY_LIMIT
): History {
  const actions = [...h.actions, a]
  const committed = Math.max(h.committed, actions.length - limit)
  return { actions, committed, redo: [] }
}

export function canUndo(h: History): boolean {
  return h.actions.length > h.committed
}

export function canRedo(h: History): boolean {
  return h.redo.length > 0
}

export function undo(h: History): History {
  if (!canUndo(h)) return h
  const last = h.actions[h.actions.length - 1]!
  return {
    actions: h.actions.slice(0, -1),
    committed: h.committed,
    redo: [...h.redo, last],
  }
}

export function redo(h: History): History {
  if (!canRedo(h)) return h
  const next = h.redo[h.redo.length - 1]!
  return {
    actions: [...h.actions, next],
    committed: h.committed,
    redo: h.redo.slice(0, -1),
  }
}

/** Actions to replay after the last "clear"; `useBase` false when a clear wiped the base layer. */
export function replayPlan(h: History): {
  useBase: boolean
  actions: Stroke[]
} {
  let start = 0
  for (let i = h.actions.length - 1; i >= 0; i--) {
    if (h.actions[i]!.kind === "clear") {
      start = i + 1
      break
    }
  }
  const actions = h.actions
    .slice(start)
    .filter((a): a is Stroke => a.kind === "stroke")
  return { useBase: start === 0, actions }
}

/** true when nothing visible was painted (strokes only erase, or everything was cleared). */
export function historyLooksEmpty(h: History, hasBase: boolean): boolean {
  const plan = replayPlan(h)
  return (
    !(plan.useBase && hasBase) && !plan.actions.some((a) => a.mode === "paint")
  )
}

/** Drop points closer than `minGap` image px to the previous one (keeps strokes light). */
export function appendPoint(
  points: Point[],
  p: Point,
  minGap: number
): Point[] {
  const last = points[points.length - 1]
  if (last && distance(last, p) < minGap) return points
  return [...points, p]
}

export type GestureState =
  | { kind: "idle" }
  | { kind: "drawing"; pointerId: number }
  | { kind: "pinching"; ids: [number, number] }
  /** a pinch ended with one finger still down: ignore it until every finger is up (no accidental stroke) */
  | { kind: "settling" }
  /** panning with one pointer (hand tool / middle mouse) */
  | { kind: "panning"; pointerId: number }

export type GestureEvent =
  | { type: "down"; pointerId: number; pointers: number; pan: boolean }
  | { type: "up"; pointerId: number; pointers: number }

/**
 * Pointer gesture transitions. `pointers` = pointers down AFTER the event. A second finger while drawing turns the
 * gesture into a pinch and the caller discards the half-drawn stroke ("abortStroke").
 */
export function nextGesture(
  s: GestureState,
  e: GestureEvent
): { state: GestureState; abortStroke?: boolean; commitStroke?: boolean } {
  if (e.type === "down") {
    if (e.pointers >= 2) {
      if (s.kind === "drawing")
        return {
          state: { kind: "pinching", ids: [s.pointerId, e.pointerId] },
          abortStroke: true,
        }
      if (s.kind === "panning")
        return { state: { kind: "pinching", ids: [s.pointerId, e.pointerId] } }
      if (s.kind === "pinching") return { state: s }
      return { state: { kind: "settling" } }
    }
    if (s.kind === "idle")
      return {
        state: e.pan
          ? { kind: "panning", pointerId: e.pointerId }
          : { kind: "drawing", pointerId: e.pointerId },
      }
    return { state: s }
  }
  // up / cancel
  if (s.kind === "drawing" && s.pointerId === e.pointerId)
    return { state: { kind: "idle" }, commitStroke: true }
  if (s.kind === "panning" && s.pointerId === e.pointerId)
    return { state: { kind: "idle" } }
  if (s.kind === "pinching")
    return { state: e.pointers === 0 ? { kind: "idle" } : { kind: "settling" } }
  if (s.kind === "settling" && e.pointers === 0)
    return { state: { kind: "idle" } }
  return { state: s }
}

/** Longest edge / pixel count of the painting canvas (iOS Safari refuses canvases above ~16.7M px). */
export const PROXY_MAX_EDGE = 4096
export const PROXY_MAX_PIXELS = 16_000_000

/**
 * Factor (<= 1) from image px to the painting canvas: big photos are painted on a smaller "proxy" canvas, strokes
 * stay in image px (the context is scaled) and the server resizes the exported mask to the photo size.
 */
export function proxyScale(image: Size): number {
  const w = Math.max(1, image.width)
  const h = Math.max(1, image.height)
  return Math.min(
    1,
    PROXY_MAX_EDGE / Math.max(w, h),
    Math.sqrt(PROXY_MAX_PIXELS / (w * h))
  )
}

/** Size of the painting canvas for an image (see proxyScale). */
export function proxySize(image: Size): Size & { scale: number } {
  const scale = proxyScale(image)
  return {
    scale,
    width: Math.max(1, Math.floor(image.width * scale)),
    height: Math.max(1, Math.floor(image.height * scale)),
  }
}
