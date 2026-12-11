"use client"

// "Ghép UGC" with several products (ugc-compose.md "Nhiều sản phẩm"): a row of product tiles over the canvas. Each tile
// shows its photo, its number and whether its area is painted; tapping a tile puts that product on the canvas (its
// photo, Tô đồ vật, Đổi ảnh, Bỏ ảnh). The last tile adds a product (up to COMPOSE_PRODUCTS_MAX). Mobile first: 56px
// tiles in a horizontally scrolling row, never wrapped out of view.
import {
  Add01Icon,
  Alert02Icon,
  CheckmarkCircle02Icon,
  Image01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { studio } from "@/lib/i18n/vi/studio"

const t = studio.products

export interface ProductTile {
  key: string
  /** photo preview, null while it has none yet */
  thumbUrl: string | null
  painted: boolean
  label: string
}

export function ProductStrip({
  products,
  active,
  max,
  maskRequired,
  disabled,
  onSelect,
  onAdd,
}: {
  products: readonly ProductTile[]
  active: number
  max: number
  /** 2+ products: an unpainted tile is flagged */
  maskRequired: boolean
  /** an upload is running: switching would cancel it */
  disabled?: boolean
  onSelect: (index: number) => void
  onAdd: () => void
}) {
  const canAdd =
    products.length < max && products.every((p) => p.thumbUrl !== null)
  return (
    <div className="flex flex-col gap-2 px-4 pt-3 lg:px-5">
      <p className="flex items-baseline justify-between gap-2 text-[13px] text-muted-foreground">
        <span>{t.heading}</span>
        <span className="tabular-nums">{t.count(products.length, max)}</span>
      </p>
      <div
        role="group"
        aria-label={t.heading}
        className="-mx-1 flex gap-2 overflow-x-auto px-1 pt-1 pb-1"
      >
        {products.map((p, i) => {
          const flagged = maskRequired && p.thumbUrl !== null && !p.painted
          return (
            <button
              key={p.key}
              type="button"
              aria-pressed={i === active}
              aria-label={t.tileAria(
                i + 1,
                p.label,
                p.thumbUrl !== null,
                p.painted
              )}
              disabled={disabled && i !== active}
              onClick={() => onSelect(i)}
              className={cn(
                "relative size-14 shrink-0 overflow-hidden rounded-xl bg-muted ring-1 ring-border transition outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50",
                i === active && "ring-2 ring-brand-red",
                flagged && i !== active && "ring-2 ring-warning"
              )}
            >
              {p.thumbUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- an uploaded media URL, already sized
                <img
                  src={p.thumbUrl}
                  alt=""
                  className="size-full object-cover"
                  draggable={false}
                />
              ) : (
                <HugeiconsIcon
                  icon={Image01Icon}
                  strokeWidth={2}
                  aria-hidden
                  className="m-auto size-5 text-muted-foreground"
                />
              )}
              <span className="absolute top-1 left-1 flex size-4.5 items-center justify-center rounded-full bg-background/90 text-[11px] leading-none font-semibold tabular-nums">
                {i + 1}
              </span>
              {p.thumbUrl && (p.painted || flagged) && (
                <span
                  className={cn(
                    "absolute right-1 bottom-1 flex size-4.5 items-center justify-center rounded-full",
                    p.painted
                      ? "bg-success text-success-foreground"
                      : "bg-warning text-warning-foreground"
                  )}
                >
                  <HugeiconsIcon
                    icon={p.painted ? CheckmarkCircle02Icon : Alert02Icon}
                    strokeWidth={2.5}
                    aria-hidden
                    className="size-3"
                  />
                </span>
              )}
            </button>
          )
        })}
        {products.length < max && (
          <button
            type="button"
            onClick={onAdd}
            disabled={!canAdd || disabled}
            aria-label={t.add}
            title={canAdd ? t.add : t.addDisabled}
            className="flex size-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-border text-[11px] font-medium text-muted-foreground transition outline-none hover:border-foreground/30 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 disabled:hover:border-border disabled:hover:text-muted-foreground"
          >
            <HugeiconsIcon
              icon={Add01Icon}
              strokeWidth={2}
              aria-hidden
              className="size-4"
            />
            {t.addShort}
          </button>
        )}
      </div>
    </div>
  )
}
