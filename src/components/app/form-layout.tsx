"use client"

// Compact form layout (Ads Agent, owner request 2026-11-10 "tối ưu không gian hiển thị"): short fields share a row on
// wide screens instead of one field per full-width row, switches are compact tiles (2 per row on wide cards), help text
// is one size smaller. Every pattern collapses to a single column on phones. Container queries (not viewport): the
// same card is narrow next to the guide panel and wide without it.
//
//   <FieldGrid>            short inputs / selects / segmented controls: 1 → 2 → 3 (or `cols={2}`) columns
//   <SwitchGrid>           SwitchTile list: SAME columns / breakpoints / gaps as FieldGrid (default 3), so tiles and
//                          fields of one card share column edges (owner 2026-11-10: "các ô phải bằng nhau")
//   <UnitInput>            an Input with its unit (%, USD, giờ…) INSIDE the field, so it is as wide as the others
//   <SwitchTile>           label + help on the left, switch on the right; the whole tile toggles (label htmlFor)
//   <InlineField>          label + help on the left, one short control on the right (stacks on phones)
import * as React from "react"
import { cn } from "cn"

import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"

/**
 * Responsive grid of short fields. `cols` = columns on wide containers (2 or 3).
 * `alignLabels`: for grids whose labels are long enough to wrap - on multi-column widths every label reserves two
 * lines and sits on the bottom of that box, so the controls of one row stay on one line.
 */
export function FieldGrid({
  cols = 3,
  alignLabels,
  as: Tag = "div",
  className,
  children,
}: {
  cols?: 2 | 3
  alignLabels?: boolean
  /** `ul` for a checklist / list of rows that must share the grid's column edges (children are `li`) */
  as?: "div" | "ul"
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className="@container/fgrid w-full">
      <Tag
        data-slot="field-grid"
        className={cn(
          "grid items-start gap-x-4 gap-y-5 @lg/fgrid:grid-cols-2",
          cols === 3 && "@3xl/fgrid:grid-cols-3",
          // a Field inside keeps its own vertical layout; nested descriptions stay readable
          "*:min-w-0",
          alignLabels &&
            "@lg/fgrid:[&>[data-slot=field]>[data-slot=field-label]]:min-h-[2lh] @lg/fgrid:[&>[data-slot=field]>[data-slot=field-label]]:items-end",
          className
        )}
      >
        {children}
      </Tag>
    </div>
  )
}

/**
 * List of SwitchTile on the same column grid as FieldGrid (`cols` 2 | 3, same container breakpoints, same 16 px column
 * gap) - a card mixing tiles and fields keeps one set of column edges. Tiles of one row stretch to equal height.
 */
export function SwitchGrid({
  cols = 3,
  className,
  children,
}: {
  cols?: 2 | 3
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className="@container/sgrid w-full">
      <div
        data-slot="switch-grid"
        className={cn(
          "grid items-stretch gap-x-4 gap-y-3 @lg/sgrid:grid-cols-2",
          cols === 3 && "@3xl/sgrid:grid-cols-3",
          className
        )}
      >
        {children}
      </div>
    </div>
  )
}

/**
 * One on/off setting as a compact bordered tile. The whole tile is the label (≥ 40 px touch target); the description
 * is linked with aria-describedby. `extra` renders under the description (badges, warnings).
 */
export function SwitchTile({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
  name,
  extra,
  className,
}: {
  id: string
  label: React.ReactNode
  description?: React.ReactNode
  checked: boolean
  onCheckedChange: (v: boolean) => void
  disabled?: boolean
  name?: string
  extra?: React.ReactNode
  className?: string
}) {
  const descId = description ? `${id}-help` : undefined
  // the switch is named by the label only (the tile wraps the help text too); the help is its description
  const labelId = `${id}-label`
  return (
    <label
      htmlFor={id}
      data-slot="switch-tile"
      data-disabled={disabled || undefined}
      className={cn(
        "flex min-h-10 cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors hover:bg-muted/40 has-[:focus-visible]:border-ring data-[disabled]:cursor-not-allowed data-[disabled]:opacity-60",
        checked && "border-primary/25 bg-primary/[0.03]",
        className
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span id={labelId} className="text-sm leading-snug font-medium">
          {label}
        </span>
        {description && (
          <span
            id={descId}
            className="text-[13px] leading-snug text-muted-foreground"
          >
            {description}
          </span>
        )}
        {extra}
      </span>
      <Switch
        id={id}
        name={name}
        className="mt-0.5 shrink-0"
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-labelledby={labelId}
        aria-describedby={descId}
      />
    </label>
  )
}

/**
 * Label + help on the left, one short control (number input, select, segmented control) on the right; stacked on
 * narrow containers. For a single setting that would otherwise waste a full row.
 */
export function InlineField({
  label,
  htmlFor,
  description,
  control,
  error,
  className,
}: {
  label: React.ReactNode
  htmlFor?: string
  description?: React.ReactNode
  control: React.ReactNode
  error?: React.ReactNode
  className?: string
}) {
  return (
    <div className="@container/ifield w-full">
      <div
        data-slot="inline-field"
        className={cn(
          "flex flex-col gap-2 @xl/ifield:flex-row @xl/ifield:items-start @xl/ifield:justify-between @xl/ifield:gap-6",
          className
        )}
      >
        <div className="flex min-w-0 flex-col gap-0.5 @xl/ifield:max-w-[65%]">
          {htmlFor ? (
            <label htmlFor={htmlFor} className="text-sm leading-snug font-medium">
              {label}
            </label>
          ) : (
            <span className="text-sm leading-snug font-medium">{label}</span>
          )}
          {description && (
            <span className="text-[13px] leading-snug text-muted-foreground">
              {description}
            </span>
          )}
        </div>
        <div className="flex shrink-0 flex-col gap-1 @xl/ifield:items-end">
          {control}
          {error}
        </div>
      </div>
    </div>
  )
}

/**
 * Input with its unit inside the field (right side, muted), full width like every other control of the grid. The unit
 * is presentational (aria-hidden); put it in the label or aria-describedby when it matters for screen readers.
 */
export function UnitInput({
  unit,
  className,
  ...props
}: React.ComponentProps<typeof Input> & { unit?: string }) {
  if (!unit) return <Input {...props} className={cn("w-full", className)} />
  return (
    <div className="relative w-full min-w-0">
      <Input {...props} className={cn("w-full pr-12", className)} />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
      >
        {unit}
      </span>
    </div>
  )
}
