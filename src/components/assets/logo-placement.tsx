"use client"

// Logo placement widgets: the 6x6 cell picker (radio group: tap a cell, arrow keys move) and the live preview that
// draws the logo over a base image with the SAME computeLogoRect math as the sharp compositor (src/lib/logo-grid.ts),
// so what you see here is where the exported file puts it. Percentages keep it exact at any display size.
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

export function LogoGridPicker({
  row,
  col,
  onChange,
  disabled,
  className,
}: {
  row: number
  col: number
  onChange: (cell: { row: number; col: number }) => void
  disabled?: boolean
  className?: string
}) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([])
  const focusCell = (r: number, c: number) => {
    const nr = Math.min(LOGO_GRID_SIZE - 1, Math.max(0, r))
    const nc = Math.min(LOGO_GRID_SIZE - 1, Math.max(0, c))
    onChange({ row: nr, col: nc })
    refs.current[nr * LOGO_GRID_SIZE + nc]?.focus()
  }
  return (
    <div
      role="radiogroup"
      aria-label={f.grid}
      className={cn(
        "grid aspect-square w-full grid-cols-6 gap-1 rounded-2xl bg-muted p-1.5",
        disabled && "pointer-events-none opacity-60",
        className
      )}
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
            disabled={disabled}
            onClick={() => onChange({ row: r, col: c })}
            onKeyDown={(e) => {
              const moves: Record<string, [number, number]> = {
                ArrowUp: [-1, 0],
                ArrowDown: [1, 0],
                ArrowLeft: [0, -1],
                ArrowRight: [0, 1],
              }
              const m = moves[e.key]
              if (!m) return
              e.preventDefault()
              focusCell(r + m[0], c + m[1])
            }}
            className={cn(
              "flex min-h-10 min-w-10 items-center justify-center rounded-lg transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
              on
                ? "bg-linear-135 from-primary-from to-primary-to text-white shadow-sm"
                : "bg-card hover:bg-brand-red/10"
            )}
          >
            <span
              aria-hidden
              className={cn(
                "size-2 rounded-full",
                on ? "bg-white" : "bg-foreground/15"
              )}
            />
          </button>
        )
      })}
    </div>
  )
}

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
      {showGrid && (
        <div className="absolute inset-0 grid grid-cols-6 grid-rows-6">
          {CELLS.map(({ row, col }) => {
            const on = row === placement.row && col === placement.col
            const common = cn(
              "[border-style:dashed] border-white/50 outline-none",
              col < LOGO_GRID_SIZE - 1 && "border-r",
              row < LOGO_GRID_SIZE - 1 && "border-b",
              on && "bg-brand-red/15 ring-2 ring-brand-red ring-inset"
            )
            return onPickCell ? (
              <button
                key={`${row}-${col}`}
                type="button"
                tabIndex={-1}
                aria-hidden
                onClick={() => onPickCell({ row, col })}
                className={cn(common, "hover:bg-white/15")}
              />
            ) : (
              <span key={`${row}-${col}`} aria-hidden className={common} />
            )
          })}
        </div>
      )}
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
