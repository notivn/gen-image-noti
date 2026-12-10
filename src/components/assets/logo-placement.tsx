"use client"

// Logo placement widgets. LogoLivePreview draws the logo over a base image with the SAME computeLogoRect math as the
// sharp compositor (src/lib/logo-grid.ts), so what you see is where the exported file puts it. LogoMoveLayer is laid
// over a preview to place the logo freely: drag the logo (mouse, finger, pen), tap the image to put the logo there, or
// focus the logo and use the arrow keys (Shift = bigger steps). While dragging, the center snaps to cell centers, grid
// lines (= between two cells) and the middle of the image; the stop it snapped to is drawn as a red guide. Only the
// logo itself blocks touch scrolling (touch-action: none), so the page still scrolls when a phone user swipes the image.
// Used by the logo preset editor and the Thư viện "Chèn logo" dialog. Percentages keep it exact at any display size.
import * as React from "react"
import { cn } from "cn"

import {
  computeLogoRect,
  LOGO_GRID_SIZE,
  snapToStops,
  type LogoPlacement,
  type Rect,
} from "@/lib/logo-grid"
import { assets as tAssets } from "@/lib/i18n/vi/assets"

const f = tAssets.logos.fields
const CELLS = Array.from(
  { length: LOGO_GRID_SIZE * LOGO_GRID_SIZE },
  (_, i) => ({
    row: Math.floor(i / LOGO_GRID_SIZE),
    col: i % LOGO_GRID_SIZE,
  })
)
/** keyboard steps, fraction of the image */
const STEP = 0.01
const STEP_FAST = 0.05

export interface PreviewBase {
  src: string
  width: number
  height: number
  alt: string
}

export type LogoCenter = { x: number; y: number }

const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(4)}%`

/** Logo drawn over the base image at computeLogoRect(base size, placement, logo size). */
export function LogoLivePreview({
  base,
  logo,
  placement,
  showGrid,
  onMove,
  snap = true,
  className,
}: {
  base: PreviewBase
  /** null = no logo yet */
  logo: { src: string; width: number; height: number; alt: string } | null
  placement: LogoPlacement
  showGrid?: boolean
  /** set = the logo can be moved (drag, tap on the image, arrow keys) */
  onMove?: (center: LogoCenter) => void
  /** snap to cell centers / grid lines / image middle while dragging */
  snap?: boolean
  className?: string
}) {
  const rect = logo
    ? computeLogoRect(base.width, base.height, {
        row: placement.row,
        col: placement.col,
        x: placement.x,
        y: placement.y,
        scale: placement.scale,
        padding: placement.padding,
        logoW: logo.width,
        logoH: logo.height,
      })
    : null
  return (
    <div
      className={cn(
        "relative w-full overflow-hidden rounded-2xl bg-muted",
        className
      )}
      style={{ aspectRatio: `${base.width} / ${base.height}` }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- data:/blob: preview, exact pixel mapping */}
      <img
        src={base.src}
        alt={base.alt}
        className="absolute inset-0 size-full object-fill"
      />
      {logo && rect && (
        // eslint-disable-next-line @next/next/no-img-element -- overlay positioned in % of the base image
        <img
          src={logo.src}
          alt={logo.alt}
          className="pointer-events-none absolute object-fill"
          style={{
            left: pct(rect.left, base.width),
            top: pct(rect.top, base.height),
            width: pct(rect.width, base.width),
            height: pct(rect.height, base.height),
            opacity: placement.opacity,
          }}
        />
      )}
      {onMove && rect ? (
        <LogoMoveLayer
          image={base}
          rect={rect}
          onMove={onMove}
          showGrid={!!showGrid}
          snap={snap}
        />
      ) : (
        showGrid && <GridLines />
      )}
    </div>
  )
}

/** Dashed 6x6 guide lines (decorative). */
export function GridLines({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 grid grid-cols-6 grid-rows-6",
        className
      )}
    >
      {CELLS.map(({ row, col }) => (
        <span
          key={`${row}-${col}`}
          className={cn(
            "[border-style:dashed] border-white/50",
            col < LOGO_GRID_SIZE - 1 && "border-r",
            row < LOGO_GRID_SIZE - 1 && "border-b"
          )}
        />
      ))}
    </div>
  )
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v))
}

/**
 * Interaction layer over a preview box whose size is `image` (natural pixels). `rect` is where the logo is now (natural
 * pixels, from computeLogoRect). Centers sent to `onMove` are already clamped so the logo
 * stays fully inside the image (what is stored is what is rendered).
 */
export function LogoMoveLayer({
  image,
  rect,
  onMove,
  showGrid,
  snap,
  label = f.handle,
}: {
  image: { width: number; height: number }
  rect: Rect
  onMove: (center: LogoCenter) => void
  showGrid: boolean
  snap: boolean
  label?: string
}) {
  const boxRef = React.useRef<HTMLDivElement>(null)
  const statusId = React.useId()
  const drag = React.useRef<{ dx: number; dy: number; id: number } | null>(null)
  const [guides, setGuides] = React.useState<{
    x: number | null
    y: number | null
  } | null>(null)

  // half the logo, as a fraction of the image: the center cannot go nearer the edge than this
  const halfW = rect.width / 2 / image.width
  const halfH = rect.height / 2 / image.height
  const fit = (x: number, y: number): LogoCenter => ({
    x: clamp(x, Math.min(halfW, 0.5), Math.max(1 - halfW, 0.5)),
    y: clamp(y, Math.min(halfH, 0.5), Math.max(1 - halfH, 0.5)),
  })
  // where the logo really is (a stored center near an edge is drawn slid inside)
  const shown = {
    x: (rect.left + rect.width / 2) / image.width,
    y: (rect.top + rect.height / 2) / image.height,
  }

  const pointAt = (e: { clientX: number; clientY: number }) => {
    const box = boxRef.current?.getBoundingClientRect()
    if (!box || box.width <= 0 || box.height <= 0) return null
    return {
      x: (e.clientX - box.left) / box.width,
      y: (e.clientY - box.top) / box.height,
    }
  }

  const place = (x: number, y: number, withSnap: boolean) => {
    let nx = x
    let ny = y
    let gx: number | null = null
    let gy: number | null = null
    if (withSnap) {
      const sx = snapToStops(x)
      const sy = snapToStops(y)
      nx = sx.value
      ny = sy.value
      gx = sx.stop
      gy = sy.stop
    }
    const next = fit(nx, ny)
    // a guide is only true if the clamp did not move the center off it
    setGuides({
      x: gx !== null && Math.abs(next.x - gx) < 1e-6 ? gx : null,
      y: gy !== null && Math.abs(next.y - gy) < 1e-6 ? gy : null,
    })
    onMove(next)
  }

  const onHandleDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    const p = pointAt(e)
    if (!p) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    e.currentTarget.focus({ preventScroll: true })
    drag.current = { dx: p.x - shown.x, dy: p.y - shown.y, id: e.pointerId }
    setGuides({ x: null, y: null })
  }
  const onHandleMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const p = pointAt(e)
    if (p) place(p.x - d.dx, p.y - d.dy, snap)
  }
  const endDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.id !== e.pointerId) return
    drag.current = null
    setGuides(null)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? STEP_FAST : STEP
    const moves: Record<string, [number, number]> = {
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
    }
    const m = moves[e.key]
    if (!m) return
    e.preventDefault()
    onMove(fit(shown.x + m[0], shown.y + m[1]))
  }

  const xPct = Math.round(shown.x * 100)
  const yPct = Math.round(shown.y * 100)
  return (
    <div
      ref={boxRef}
      className="absolute inset-0 cursor-crosshair"
      // tap / click on the image: the logo center goes there (keyboard users move the logo button instead)
      onClick={(e) => {
        const p = pointAt(e)
        if (p) {
          place(p.x, p.y, snap)
          setGuides(null)
        }
      }}
      title={f.moveArea}
    >
      {showGrid && <GridLines />}
      {showGrid && (
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <span className="absolute inset-y-0 left-1/2 w-px bg-white/70" />
          <span className="absolute inset-x-0 top-1/2 h-px bg-white/70" />
        </div>
      )}
      {guides?.x !== null && guides?.x !== undefined && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-brand-red"
          style={{ left: `${guides.x * 100}%` }}
        />
      )}
      {guides?.y !== null && guides?.y !== undefined && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 h-0.5 -translate-y-1/2 bg-brand-red"
          style={{ top: `${guides.y * 100}%` }}
        />
      )}
      <button
        type="button"
        aria-label={label}
        aria-describedby={statusId}
        onPointerDown={onHandleDown}
        onPointerMove={onHandleMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
        className={cn(
          "absolute -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-md outline-none active:cursor-grabbing",
          "ring-2 ring-white/90 ring-offset-1 ring-offset-brand-red/80 focus-visible:ring-[3px] focus-visible:ring-white",
          // at least a 40px target, even for a small logo
          "min-h-10 min-w-10"
        )}
        style={{
          left: `${shown.x * 100}%`,
          top: `${shown.y * 100}%`,
          width: pct(rect.width, image.width),
          height: pct(rect.height, image.height),
        }}
      />
      <span id={statusId} className="sr-only" aria-live="polite">
        {f.positionText(xPct, yPct)}
      </span>
    </div>
  )
}

/** Tiny map for list cards: where the logo center sits on the image. */
export function LogoPositionIndicator({ x, y }: LogoCenter) {
  return (
    <span
      aria-hidden
      className="relative block size-6 shrink-0 overflow-hidden rounded-[5px] border bg-card"
    >
      <span className="absolute inset-y-0 left-1/2 w-px bg-border" />
      <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
      <span
        className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-red"
        style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
      />
    </span>
  )
}

/** Transparency checkerboard (token colors) behind logos, so white and dark logos both stay visible. */
export const CHECKERBOARD =
  "bg-[conic-gradient(var(--color-muted)_25%,var(--color-card)_0_50%,var(--color-muted)_0_75%,var(--color-card)_0)] bg-[length:14px_14px]"
