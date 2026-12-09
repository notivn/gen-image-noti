"use client"

// Logo placement widgets: the live preview that draws the logo over a base image with the SAME computeLogoRect math as
// the sharp compositor (src/lib/logo-grid.ts), so what you see here is where the exported file puts it, and the 6x6
// cell picker laid over that preview (radio group: tap a cell on the image, arrow keys move; same idea as the library
// logo dialog). Percentages keep it exact at any display size.
import * as React from "react"
import { cn } from "cn"

import {
  computeLogoRect,
  LOGO_GRID_SIZE,
  type LogoPlacement,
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

export interface PreviewBase {
  src: string
  width: number
  height: number
  alt: string
}

/** Logo drawn over the base image at computeLogoRect(base size, placement, logo size). */
export function LogoLivePreview({
  base,
  logo,
  placement,
  showGrid,
  onPickCell,
  className,
}: {
  base: PreviewBase
  /** null = no logo yet */
  logo: { src: string; width: number; height: number; alt: string } | null
  placement: LogoPlacement
  showGrid?: boolean
  /** tapping a grid cell on the preview moves the logo there */
  onPickCell?: (cell: { row: number; col: number }) => void
  className?: string
}) {
  const rect = logo
    ? computeLogoRect(base.width, base.height, {
        row: placement.row,
        col: placement.col,
        scale: placement.scale,
        padding: placement.padding,
        logoW: logo.width,
        logoH: logo.height,
      })
    : null
  const pct = (v: number, of: number) => `${(v / of) * 100}%`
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
      {onPickCell ? (
        <CellOverlay
          row={placement.row}
          col={placement.col}
          showGrid={!!showGrid}
          onPick={onPickCell}
        />
      ) : (
        showGrid && (
          <div
            aria-hidden
            className="absolute inset-0 grid grid-cols-6 grid-rows-6"
          >
            {CELLS.map(({ row, col }) => (
              <span
                key={`${row}-${col}`}
                className={cellLines(
                  row,
                  col,
                  row === placement.row && col === placement.col
                )}
              />
            ))}
          </div>
        )
      )}
    </div>
  )
}

function cellLines(row: number, col: number, on: boolean) {
  return cn(
    "[border-style:dashed] border-white/50",
    col < LOGO_GRID_SIZE - 1 && "border-r",
    row < LOGO_GRID_SIZE - 1 && "border-b",
    on && "bg-brand-red/15 ring-2 ring-brand-red ring-inset"
  )
}

const MOVES: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
}

/**
 * The 36 cells over the preview as a radio group (roving tabindex, arrow keys move and select). Cells stay tappable
 * when the grid lines are hidden ("Hiện lưới" off), so the logo can always be moved by tapping the image.
 */
function CellOverlay({
  row,
  col,
  showGrid,
  onPick,
}: {
  row: number
  col: number
  showGrid: boolean
  onPick: (cell: { row: number; col: number }) => void
}) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([])
  const move = (r: number, c: number) => {
    const nr = Math.min(LOGO_GRID_SIZE - 1, Math.max(0, r))
    const nc = Math.min(LOGO_GRID_SIZE - 1, Math.max(0, c))
    onPick({ row: nr, col: nc })
    refs.current[nr * LOGO_GRID_SIZE + nc]?.focus()
  }
  return (
    <div
      role="radiogroup"
      aria-label={f.grid}
      className="absolute inset-0 grid grid-cols-6 grid-rows-6"
    >
      {CELLS.map(({ row: r, col: c }) => {
        const on = r === row && c === col
        return (
          <button
            key={`${r}-${c}`}
            ref={(el) => {
              refs.current[r * LOGO_GRID_SIZE + c] = el
            }}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={f.cell(r + 1, c + 1)}
            tabIndex={on ? 0 : -1}
            onClick={() => onPick({ row: r, col: c })}
            onKeyDown={(e) => {
              const m = MOVES[e.key]
              if (!m) return
              e.preventDefault()
              move(r + m[0], c + m[1])
            }}
            className={cn(
              "cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-white focus-visible:ring-inset",
              showGrid
                ? cn(cellLines(r, c, on), !on && "hover:bg-white/15")
                : "hover:bg-white/10"
            )}
          />
        )
      })}
    </div>
  )
}

/** Tiny 6x6 indicator for list cards: the chosen cell filled. */
export function LogoCellIndicator({ row, col }: { row: number; col: number }) {
  return (
    <span
      aria-hidden
      className="grid size-6 shrink-0 grid-cols-6 gap-px overflow-hidden rounded-[5px] bg-border p-px"
    >
      {CELLS.map((c) => (
        <span
          key={`${c.row}-${c.col}`}
          className={
            c.row === row && c.col === col ? "bg-brand-red" : "bg-card"
          }
        />
      ))}
    </span>
  )
}

/** Transparency checkerboard (token colors) behind logos, so white and dark logos both stay visible. */
export const CHECKERBOARD =
  "bg-[conic-gradient(var(--color-muted)_25%,var(--color-card)_0_50%,var(--color-muted)_0_75%,var(--color-card)_0)] bg-[length:14px_14px]"
