"use client"

// MaskPainter ("Bút tô đồ vật", ugc-compose.md): paint the product area on a photo with a finger or a mouse.
// - Works in IMAGE pixels: strokes are stored in image px; the painting canvas is a "proxy" capped at 4096 px / 16M px
//   (iOS canvas memory limit) drawn through a scaled context, the view is a CSS transform on top. The exported PNG has
//   the proxy size; the server resizes masks to the photo size (sanitizeMask).
// - Pointer Events + touch-action:none: 1 pointer = draw (interpolated segments), 2 pointers = pinch zoom + pan (the
//   half-drawn stroke is discarded), wheel / buttons zoom on desktop, hand tool pans with one pointer.
// - Brush / eraser, 3 sizes + slider, undo / redo (30 steps, Ctrl+Z / Ctrl+Shift+Z), clear (undoable).
// - Desktop shortcuts (listed in a small line under the tools): hold Space = hand tool, hold Alt = eraser,
//   wheel = zoom, Shift + wheel = brush size.
// - Export: black/white PNG (white = product) + the history, kept by the form as a draft; reopening replays the draft
//   (the canvas is drawn as soon as it mounts). Closing with new strokes ("Huỷ", Escape) asks first.
// - Temporary canvases are shrunk to 0 x 0 right after use (iOS frees canvas memory late).
// Pure logic (coordinates, history, gestures) lives in ./mask-math.ts.
import * as React from "react"
import {
  Delete02Icon,
  Eraser01Icon,
  Hold04Icon,
  PaintBrush04Icon,
  Redo02Icon,
  Undo02Icon,
  ZoomInAreaIcon,
  ZoomOutAreaIcon,
  CenterFocusIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import { cn } from "cn"

import { ConfirmDialog } from "@/components/app"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { studio } from "@/lib/i18n/vi/studio"

import {
  appendPoint,
  BRUSH_MAX,
  BRUSH_MIN,
  BRUSH_PRESETS,
  brushPx,
  canRedo,
  effectiveTool,
  canUndo,
  emptyHistory,
  fitView,
  historyLooksEmpty,
  nextGesture,
  pinchView,
  proxySize,
  pushAction,
  redo as redoHistory,
  replayPlan,
  startPinch,
  toImage,
  undo as undoHistory,
  wheelBrush,
  zoomAt,
  type BrushPreset,
  type GestureState,
  type HeldKeys,
  type History,
  type PinchStart,
  type Point,
  type Stroke,
  type Tool,
  type View,
} from "./mask-math"

const t = studio.mask

/** What the form keeps between openings (and restores after a reload via `baseUrl`). */
export interface MaskDraft {
  history: History
  /** a previously saved mask (black/white PNG) used as the starting layer */
  baseUrl?: string | null
}

export interface MaskResult {
  draft: MaskDraft
  /** black/white PNG at image resolution; null when nothing is painted */
  blob: Blob | null
  empty: boolean
}

export interface MaskPainterProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  imageUrl: string
  imageWidth: number
  imageHeight: number
  value?: MaskDraft | null
  onDone: (result: MaskResult) => void | Promise<void>
}

function strokeColor(el: Element | null): string {
  if (!el) return "red"
  const v = getComputedStyle(el).getPropertyValue("--brand-red").trim()
  return v || "red"
}

function drawSegment(
  ctx: CanvasRenderingContext2D,
  mode: Stroke["mode"],
  size: number,
  color: string,
  from: Point,
  to: Point
) {
  ctx.globalCompositeOperation =
    mode === "erase" ? "destination-out" : "source-over"
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = size
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  if (from.x === to.x && from.y === to.y) {
    ctx.beginPath()
    ctx.arc(to.x, to.y, size / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  ctx.beginPath()
  ctx.moveTo(from.x, from.y)
  ctx.lineTo(to.x, to.y)
  ctx.stroke()
}

/** Full stroke with quadratic smoothing through the midpoints (used on replay). */
function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, color: string) {
  const pts = s.points
  if (pts.length === 0) return
  if (pts.length < 3) {
    drawSegment(ctx, s.mode, s.size, color, pts[0]!, pts[pts.length - 1]!)
    return
  }
  ctx.globalCompositeOperation =
    s.mode === "erase" ? "destination-out" : "source-over"
  ctx.strokeStyle = color
  ctx.lineWidth = s.size
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.beginPath()
  ctx.moveTo(pts[0]!.x, pts[0]!.y)
  for (let i = 1; i < pts.length - 1; i++) {
    const mid = {
      x: (pts[i]!.x + pts[i + 1]!.x) / 2,
      y: (pts[i]!.y + pts[i + 1]!.y) / 2,
    }
    ctx.quadraticCurveTo(pts[i]!.x, pts[i]!.y, mid.x, mid.y)
  }
  const last = pts[pts.length - 1]!
  ctx.lineTo(last.x, last.y)
  ctx.stroke()
}

/** Shrink a temporary canvas so its memory is released now (iOS Safari caps the total canvas memory). */
function releaseCanvas(c: HTMLCanvasElement) {
  c.width = 0
  c.height = 0
}

/** black/white mask (white = painted) -> colored layer with alpha at the proxy size, for a restored draft */
async function loadBaseLayer(
  url: string,
  width: number,
  height: number,
  color: string
): Promise<HTMLCanvasElement | null> {
  const img = new Image()
  img.decoding = "async"
  img.src = url
  try {
    await img.decode()
  } catch {
    return null
  }
  const c = document.createElement("canvas")
  c.width = width
  c.height = height
  const ctx = c.getContext("2d", { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(img, 0, 0, width, height)
  const data = ctx.getImageData(0, 0, width, height)
  const px = data.data
  for (let i = 0; i < px.length; i += 4) {
    const lum = 0.299 * px[i]! + 0.587 * px[i + 1]! + 0.114 * px[i + 2]!
    px[i + 3] = lum >= 128 ? 255 : 0
  }
  ctx.putImageData(data, 0, 0)
  // recolor with the brush color, keeping the alpha
  ctx.globalCompositeOperation = "source-in"
  ctx.fillStyle = color
  ctx.fillRect(0, 0, width, height)
  return c
}

function ToolButton({
  icon,
  label,
  active,
  onClick,
  disabled,
}: {
  icon: IconSvgElement
  label: string
  active?: boolean
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <Button
      type="button"
      variant={active ? "secondary" : "ghost"}
      size="sm"
      aria-pressed={active}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "h-10 min-w-10 flex-col gap-0.5 px-2 text-[11px] sm:h-9 sm:flex-row sm:gap-1.5 sm:px-3 sm:text-sm",
        active && "bg-brand-red/10 text-brand-ink hover:bg-brand-red/15"
      )}
    >
      <HugeiconsIcon icon={icon} strokeWidth={2} aria-hidden />
      <span>{label}</span>
    </Button>
  )
}

function IconButton({
  icon,
  label,
  onClick,
  disabled,
}: {
  icon: IconSvgElement
  label: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="pointer-coarse:size-10"
    >
      <HugeiconsIcon icon={icon} strokeWidth={2} aria-hidden />
    </Button>
  )
}

export function MaskPainter(props: MaskPainterProps) {
  /** set by the painter body: returns true when it took over the close (asks before discarding strokes) */
  const closeGuardRef = React.useRef<(() => boolean) | null>(null)
  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open && closeGuardRef.current?.()) return
        props.onOpenChange(open)
      }}
    >
      <DialogContent
        showCloseButton={false}
        // phones: full screen; desktop: a large dialog
        className="inset-0 top-0 flex h-dvh max-h-none flex-col gap-0 overflow-hidden rounded-none p-0 pb-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-[min(92dvh,960px)] sm:max-h-none sm:w-[calc(100vw-3rem)] sm:max-w-5xl sm:gap-0 sm:rounded-4xl sm:p-0"
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        {props.open && <PainterBody {...props} closeGuardRef={closeGuardRef} />}
      </DialogContent>
    </Dialog>
  )
}

function PainterBody({
  onOpenChange,
  imageUrl,
  imageWidth,
  imageHeight,
  value,
  onDone,
  closeGuardRef,
}: MaskPainterProps & {
  closeGuardRef: React.RefObject<(() => boolean) | null>
}) {
  const image = React.useMemo(
    () => ({ width: imageWidth, height: imageHeight }),
    [imageWidth, imageHeight]
  )
  /** painting canvas size + image px -> canvas px factor */
  const proxy = React.useMemo(() => proxySize(image), [image])
  const stageRef = React.useRef<HTMLDivElement>(null)
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null)
  const cursorRef = React.useRef<HTMLDivElement>(null)
  const baseRef = React.useRef<HTMLCanvasElement | null>(null)
  const colorRef = React.useRef("red")
  const [stage, setStage] = React.useState({ width: 0, height: 0 })
  /** null = fitted to the stage (follows resizes) */
  const [userView, setView] = React.useState<View | null>(null)
  const viewRef = React.useRef<View | null>(null)
  const [history, setHistory] = React.useState<History>(
    () => value?.history ?? emptyHistory()
  )
  const historyRef = React.useRef(history)
  const [tool, setTool] = React.useState<Tool>("paint")
  /** Space / Alt held on a keyboard: temporary hand tool / eraser */
  const [held, setHeld] = React.useState<HeldKeys>({
    space: false,
    alt: false,
  })
  const activeTool = effectiveTool(tool, held)
  const [brush, setBrush] = React.useState<number>(BRUSH_PRESETS.m)
  const [baseReady, setBaseReady] = React.useState(!value?.baseUrl)
  const [hasBase, setHasBase] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [confirmDiscard, setConfirmDiscard] = React.useState(false)
  /** the history this opening started from: anything else means new strokes to protect */
  const [initialHistory] = React.useState(history)
  const dirty = history !== initialHistory

  const gesture = React.useRef<GestureState>({ kind: "idle" })
  const pointers = React.useRef(new Map<number, Point>())
  const pinch = React.useRef<PinchStart | null>(null)
  const panStart = React.useRef<{ p: Point; view: View } | null>(null)
  const current = React.useRef<Stroke | null>(null)

  React.useEffect(() => {
    historyRef.current = history
  }, [history])

  // "Huỷ", Escape, the dialog closing: ask before throwing away new strokes
  const requestClose = React.useCallback(() => {
    if (saving) return
    if (dirty) setConfirmDiscard(true)
    else onOpenChange(false)
  }, [dirty, saving, onOpenChange])
  React.useEffect(() => {
    closeGuardRef.current = () => {
      if (!dirty && !saving) return false
      if (!saving) setConfirmDiscard(true)
      return true
    }
    return () => {
      closeGuardRef.current = null
    }
  }, [closeGuardRef, dirty, saving])
  const fit = React.useMemo(
    () => (stage.width > 0 ? fitView(image, stage, 12) : null),
    [image, stage]
  )
  const view = userView ?? fit
  React.useEffect(() => {
    viewRef.current = view
  }, [view])

  // stage size
  React.useEffect(() => {
    const el = stageRef.current
    if (!el) return
    colorRef.current = strokeColor(el)
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return
      const { width, height } = entry.contentRect
      setStage({ width, height })
      // a new stage size (rotation, resize) re-fits the photo
      setView(null)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  /** context of the painting canvas, scaled so that strokes are drawn in image px */
  const paintContext = React.useCallback(
    (canvas: HTMLCanvasElement | null) => {
      const ctx = canvas?.getContext("2d")
      if (!ctx) return null
      ctx.setTransform(proxy.scale, 0, 0, proxy.scale, 0, 0)
      return ctx
    },
    [proxy.scale]
  )

  /** Redraw `canvas` (default: the visible one) from the base layer + the history. */
  const render = React.useCallback(
    (target?: HTMLCanvasElement) => {
      const canvas = target ?? canvasRef.current
      const ctx = canvas?.getContext("2d")
      if (!canvas || !ctx) return
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalCompositeOperation = "source-over"
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const plan = replayPlan(historyRef.current)
      if (plan.useBase && baseRef.current) ctx.drawImage(baseRef.current, 0, 0)
      ctx.setTransform(proxy.scale, 0, 0, proxy.scale, 0, 0)
      for (const s of plan.actions) drawStroke(ctx, s, colorRef.current)
      ctx.globalCompositeOperation = "source-over"
    },
    [proxy.scale]
  )
  const renderRef = React.useRef(render)
  React.useEffect(() => {
    renderRef.current = render
  }, [render])

  // the canvas only exists once the stage is measured: draw the draft the moment it mounts (reopening the painter
  // used to show a blank canvas until the next stroke)
  const setCanvas = React.useCallback((el: HTMLCanvasElement | null) => {
    canvasRef.current = el
    if (el) renderRef.current()
  }, [])

  // restored draft: base layer from the saved mask
  React.useEffect(() => {
    let cancelled = false
    if (!value?.baseUrl) return
    void loadBaseLayer(
      value.baseUrl,
      proxy.width,
      proxy.height,
      colorRef.current
    ).then((layer) => {
      if (cancelled) {
        if (layer) releaseCanvas(layer)
        return
      }
      baseRef.current = layer
      setHasBase(!!layer)
      setBaseReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [value?.baseUrl, proxy.width, proxy.height])

  // free the base layer when the painter closes
  React.useEffect(
    () => () => {
      if (baseRef.current) releaseCanvas(baseRef.current)
      baseRef.current = null
    },
    []
  )

  React.useEffect(() => {
    render()
  }, [baseReady, history, render])

  // Ctrl+Z / Cmd+Z = undo, Ctrl+Shift+Z / Ctrl+Y = redo
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || confirmDiscard) return
      const k = e.key.toLowerCase()
      if (k === "z" && !e.shiftKey) {
        e.preventDefault()
        setHistory(undoHistory)
      } else if ((k === "z" && e.shiftKey) || k === "y") {
        e.preventDefault()
        setHistory(redoHistory)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [confirmDiscard])

  // hold Space = hand tool, hold Alt = eraser (released on keyup or when the window loses focus)
  const confirmOpenRef = React.useRef(confirmDiscard)
  React.useEffect(() => {
    confirmOpenRef.current = confirmDiscard
  }, [confirmDiscard])
  React.useEffect(() => {
    const typing = (el: EventTarget | null) =>
      el instanceof HTMLElement &&
      (el.isContentEditable ||
        el.tagName === "TEXTAREA" ||
        (el.tagName === "INPUT" && (el as HTMLInputElement).type !== "range"))
    const onKey = (e: KeyboardEvent) => {
      const down = e.type === "keydown"
      // the discard dialog owns the keyboard (Space on its buttons); key releases still count
      if (down && confirmOpenRef.current) return
      if (e.code === "Space") {
        if (typing(e.target) || e.ctrlKey || e.metaKey) return
        // keeps a focused button from being "clicked" by Space
        e.preventDefault()
        setHeld((h) => (h.space === down ? h : { ...h, space: down }))
      } else if (e.key === "Alt") {
        // keeps the browser menu bar from taking focus (Windows)
        e.preventDefault()
        setHeld((h) => (h.alt === down ? h : { ...h, alt: down }))
      }
    }
    const release = () => setHeld({ space: false, alt: false })
    window.addEventListener("keydown", onKey)
    window.addEventListener("keyup", onKey)
    window.addEventListener("blur", release)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("keyup", onKey)
      window.removeEventListener("blur", release)
    }
  }, [])

  // wheel zoom (non-passive so the page does not scroll)
  React.useEffect(() => {
    const el = stageRef.current
    if (!el || !fit) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (e.shiftKey) {
        // Shift + wheel = brush size (Windows turns Shift + wheel into a horizontal scroll: deltaX)
        const delta = e.deltaY || e.deltaX
        if (delta) setBrush((b) => wheelBrush(b, delta))
        return
      }
      const v = viewRef.current
      if (!v) return
      const rect = el.getBoundingClientRect()
      const anchor = { x: e.clientX - rect.left, y: e.clientY - rect.top }
      setView(
        zoomAt(
          v,
          anchor,
          v.scale * Math.exp(-e.deltaY * 0.0015),
          fit,
          image,
          stage
        )
      )
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [fit, image, stage])

  const localPoint = (e: React.PointerEvent): Point => {
    const rect = stageRef.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const sizePx = brushPx(brush, image)

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!view || !baseReady) return
    if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 1) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = localPoint(e)
    pointers.current.set(e.pointerId, p)
    const pan =
      activeTool === "pan" || (e.pointerType === "mouse" && e.button === 1)
    const next = nextGesture(gesture.current, {
      type: "down",
      pointerId: e.pointerId,
      pointers: pointers.current.size,
      pan,
    })
    if (next.abortStroke) {
      current.current = null
      render()
    }
    gesture.current = next.state
    if (next.state.kind === "drawing") {
      const ip = toImage(p, view)
      current.current = {
        kind: "stroke",
        mode: activeTool === "erase" ? "erase" : "paint",
        size: sizePx,
        points: [ip],
      }
      const ctx = paintContext(canvasRef.current)
      if (ctx)
        drawSegment(ctx, current.current.mode, sizePx, colorRef.current, ip, ip)
    } else if (next.state.kind === "panning") {
      panStart.current = { p, view }
    } else if (next.state.kind === "pinching") {
      const [a, b] = [...pointers.current.values()]
      pinch.current = startPinch(a!, b!, view)
    }
  }

  /** brush outline under the mouse, moved without re-rendering the painter */
  function moveCursor(p: Point | null) {
    const el = cursorRef.current
    if (!el) return
    if (!p) {
      el.style.display = "none"
      return
    }
    el.style.display = "block"
    el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const p = localPoint(e)
    if (e.pointerType === "mouse") moveCursor(p)
    if (!pointers.current.has(e.pointerId) || !view || !fit) return
    pointers.current.set(e.pointerId, p)
    const g = gesture.current
    if (
      g.kind === "drawing" &&
      g.pointerId === e.pointerId &&
      current.current
    ) {
      const ctx = paintContext(canvasRef.current)
      const events =
        typeof e.nativeEvent.getCoalescedEvents === "function"
          ? e.nativeEvent.getCoalescedEvents()
          : []
      const rect = stageRef.current!.getBoundingClientRect()
      const samples = events.length
        ? events.map((ev) => ({
            x: ev.clientX - rect.left,
            y: ev.clientY - rect.top,
          }))
        : [p]
      for (const sp of samples) {
        const ip = toImage(sp, view)
        const pts = current.current.points
        const prev = pts[pts.length - 1]!
        const next = appendPoint(
          pts,
          ip,
          Math.max(1, current.current.size * 0.08)
        )
        if (next !== pts) {
          current.current.points = next
          if (ctx)
            drawSegment(
              ctx,
              current.current.mode,
              current.current.size,
              colorRef.current,
              prev,
              ip
            )
        }
      }
    } else if (g.kind === "pinching" && pinch.current) {
      const a = pointers.current.get(g.ids[0])
      const b = pointers.current.get(g.ids[1])
      if (a && b) setView(pinchView(pinch.current, a, b, fit, image, stage))
    } else if (g.kind === "panning" && panStart.current) {
      const s = panStart.current
      setView(
        zoomAt(
          {
            ...s.view,
            x: s.view.x + (p.x - s.p.x),
            y: s.view.y + (p.y - s.p.y),
          },
          p,
          s.view.scale,
          fit,
          image,
          stage
        )
      )
    }
  }

  function onPointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.delete(e.pointerId)
    const next = nextGesture(gesture.current, {
      type: "up",
      pointerId: e.pointerId,
      pointers: pointers.current.size,
    })
    gesture.current = next.state
    if (next.commitStroke && current.current) {
      const stroke = current.current
      current.current = null
      setHistory((h) => pushAction(h, stroke))
    }
    if (next.state.kind !== "pinching") pinch.current = null
    if (next.state.kind !== "panning") panStart.current = null
  }

  function zoomBy(factor: number) {
    if (!view || !fit) return
    setView(
      zoomAt(
        view,
        { x: stage.width / 2, y: stage.height / 2 },
        view.scale * factor,
        fit,
        image,
        stage
      )
    )
  }

  async function finish() {
    setSaving(true)
    // a fresh canvas with the full replay: the result never depends on what the visible canvas happens to show
    const work = document.createElement("canvas")
    work.width = proxy.width
    work.height = proxy.height
    try {
      render(work)
      const empty =
        historyLooksEmpty(history, hasBase) || !hasPaintedPixels(work)
      let blob: Blob | null = null
      if (!empty) {
        const o = work.getContext("2d")!
        o.setTransform(1, 0, 0, 1, 0, 0)
        o.globalCompositeOperation = "source-in"
        o.fillStyle = "white"
        o.fillRect(0, 0, work.width, work.height)
        o.globalCompositeOperation = "destination-over"
        o.fillStyle = "black"
        o.fillRect(0, 0, work.width, work.height)
        blob = await new Promise<Blob | null>((resolve) =>
          work.toBlob(resolve, "image/png")
        )
      }
      releaseCanvas(work)
      await onDone({
        draft: { history, baseUrl: value?.baseUrl ?? null },
        blob,
        empty,
      })
    } finally {
      releaseCanvas(work)
      setSaving(false)
    }
  }

  const fitScale = fit?.scale ?? 1
  const zoomPct = view ? Math.round((view.scale / fitScale) * 100) : 100
  const presetActive = (Object.keys(BRUSH_PRESETS) as BrushPreset[]).find(
    (k) => Math.abs(BRUSH_PRESETS[k] - brush) < 1e-6
  )
  const cursorSize = view ? sizePx * view.scale : 0
  const showCursor = activeTool !== "pan" && cursorSize > 0

  return (
    <>
      <header className="flex items-start justify-between gap-3 border-b px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 sm:px-5 sm:pt-4">
        <div className="min-w-0">
          <DialogTitle className="text-base font-semibold">
            {t.title}
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-[13px] text-muted-foreground">
            {t.description}
          </DialogDescription>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            className="pointer-coarse:h-10"
            onClick={requestClose}
            disabled={saving}
          >
            {t.cancel}
          </Button>
          <Button
            type="button"
            className="pointer-coarse:h-10"
            onClick={() => void finish()}
            disabled={saving || !baseReady}
          >
            {saving && <Spinner aria-hidden />}
            {saving ? t.saving : t.done}
          </Button>
        </div>
      </header>

      <div
        ref={stageRef}
        role="application"
        aria-label={t.canvasLabel}
        className={cn(
          "relative min-h-0 flex-1 touch-none overflow-hidden bg-muted/60 select-none",
          activeTool === "pan"
            ? "cursor-grab active:cursor-grabbing"
            : "cursor-none"
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") moveCursor(null)
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {view && (
          <div
            className="absolute top-0 left-0 origin-top-left"
            style={{
              width: imageWidth,
              height: imageHeight,
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- authenticated media URL, exact pixel size */}
            <img
              src={imageUrl}
              alt=""
              draggable={false}
              className="pointer-events-none absolute inset-0 size-full max-w-none"
            />
            <canvas
              ref={setCanvas}
              width={proxy.width}
              height={proxy.height}
              className="pointer-events-none absolute inset-0 size-full opacity-55"
            />
          </div>
        )}
        {!baseReady && (
          <div className="absolute inset-0 grid place-items-center">
            <Spinner aria-hidden />
          </div>
        )}
        <div
          ref={cursorRef}
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-0 left-0 hidden rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.5)]",
            !showCursor && "invisible"
          )}
          style={{ width: cursorSize, height: cursorSize }}
        />
        <div className="pointer-events-none absolute top-3 right-3 rounded-full bg-background/80 px-2.5 py-1 text-xs font-medium tabular-nums shadow-sm">
          {zoomPct}%
        </div>
      </div>

      <footer className="flex flex-col gap-2 border-t px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:px-5 sm:py-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-1 sm:justify-start">
            <div
              role="group"
              aria-label={t.tools}
              className="flex items-center gap-1"
            >
              <ToolButton
                icon={PaintBrush04Icon}
                label={t.brush}
                active={activeTool === "paint"}
                onClick={() => setTool("paint")}
              />
              <ToolButton
                icon={Eraser01Icon}
                label={t.eraser}
                active={activeTool === "erase"}
                onClick={() => setTool("erase")}
              />
              <ToolButton
                icon={Hold04Icon}
                label={t.pan}
                active={activeTool === "pan"}
                onClick={() => setTool("pan")}
              />
            </div>
            <div className="flex items-center gap-0.5 sm:ml-2">
              <IconButton
                icon={Undo02Icon}
                label={t.undoShortcut}
                onClick={() => setHistory(undoHistory)}
                disabled={!canUndo(history)}
              />
              <IconButton
                icon={Redo02Icon}
                label={t.redoShortcut}
                onClick={() => setHistory(redoHistory)}
                disabled={!canRedo(history)}
              />
              <IconButton
                icon={Delete02Icon}
                label={t.clear}
                onClick={() =>
                  setHistory((h) => pushAction(h, { kind: "clear" }))
                }
                disabled={historyLooksEmpty(history, hasBase)}
              />
            </div>
          </div>
          <ShortcutHint />
        </div>
        <div className="flex items-center gap-2">
          <span className="sr-only" id="mask-brush-size">
            {t.size}
          </span>
          <div
            role="group"
            aria-labelledby="mask-brush-size"
            className="flex items-center gap-1"
          >
            {(Object.keys(BRUSH_PRESETS) as BrushPreset[]).map((k) => (
              <Button
                key={k}
                type="button"
                variant={presetActive === k ? "secondary" : "ghost"}
                size="sm"
                aria-pressed={presetActive === k}
                onClick={() => setBrush(BRUSH_PRESETS[k])}
                className={cn(
                  "h-10 min-w-10 px-2 sm:h-8",
                  presetActive === k && "bg-brand-red/10 text-brand-ink"
                )}
              >
                {t.sizes[k]}
              </Button>
            ))}
          </div>
          <input
            type="range"
            aria-label={t.size}
            min={BRUSH_MIN * 1000}
            max={BRUSH_MAX * 1000}
            value={Math.round(brush * 1000)}
            onChange={(e) => setBrush(Number(e.target.value) / 1000)}
            className="h-10 min-w-0 flex-1 accent-[var(--brand-red)] sm:w-28 sm:flex-none"
          />
          <div className="flex items-center gap-0.5">
            <IconButton
              icon={ZoomOutAreaIcon}
              label={t.zoomOut}
              onClick={() => zoomBy(1 / 1.5)}
              disabled={zoomPct <= 100}
            />
            <IconButton
              icon={CenterFocusIcon}
              label={t.fit}
              onClick={() => setView(null)}
              disabled={zoomPct === 100}
            />
            <IconButton
              icon={ZoomInAreaIcon}
              label={t.zoomIn}
              onClick={() => zoomBy(1.5)}
              disabled={zoomPct >= 800}
            />
          </div>
        </div>
      </footer>

      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title={t.discardTitle}
        description={t.discardDescription}
        confirmLabel={t.discardConfirm}
        cancelLabel={t.keepPainting}
        destructive
        onConfirm={() => onOpenChange(false)}
      />
    </>
  )
}

/** Small line of desktop shortcuts under the tools; hidden on touch screens (no keyboard, no wheel). */
function ShortcutHint() {
  return (
    <p
      aria-label={t.shortcutsLabel}
      className="hidden flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[11px] leading-4 text-muted-foreground pointer-fine:flex"
    >
      {t.shortcuts.map((s) => (
        <span key={s.label} className="inline-flex items-center gap-1">
          {s.hold && <span>{t.holdKey}</span>}
          {s.keys.map((k, i) => (
            <React.Fragment key={k}>
              {i > 0 && <span aria-hidden>+</span>}
              <kbd className="rounded border bg-muted px-1 font-sans text-[10px] leading-4 font-medium text-foreground/80">
                {k}
              </kbd>
            </React.Fragment>
          ))}
          <span>: {s.label}</span>
        </span>
      ))}
    </p>
  )
}

/** Cheap "anything painted?" check on a 128 px copy of the mask canvas. */
function hasPaintedPixels(canvas: HTMLCanvasElement): boolean {
  const small = document.createElement("canvas")
  const scale = 128 / Math.max(canvas.width, canvas.height)
  small.width = Math.max(1, Math.round(canvas.width * scale))
  small.height = Math.max(1, Math.round(canvas.height * scale))
  const ctx = small.getContext("2d", { willReadFrequently: true })
  if (!ctx) return true
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(canvas, 0, 0, small.width, small.height)
  const px = ctx.getImageData(0, 0, small.width, small.height).data
  releaseCanvas(small)
  for (let i = 3; i < px.length; i += 4) if (px[i]! > 8) return true
  return false
}
