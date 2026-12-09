"use client"

// "Chọn tất cả n …" row above a list whose own header checkbox is hidden (DataTable cards on phones, the workflow card
// grid) - Ads Agent only, not vendored. The visible text is the checkbox's only label (no duplicate aria-label); the
// optional hint is linked with aria-describedby.
import * as React from "react"
import { cn } from "cn"

import { Checkbox } from "@/components/ui/checkbox"

export function SelectAllRow({
  label,
  hint,
  selected,
  total,
  onCheckedChange,
  className,
}: {
  label: string
  hint?: string
  /** how many of the `total` items are selected (drives checked / indeterminate) */
  selected: number
  total: number
  onCheckedChange: (checked: boolean) => void
  className?: string
}) {
  const id = React.useId()
  const hintId = `${id}-hint`
  const all = total > 0 && selected >= total
  return (
    <div
      className={cn(
        "flex min-h-10 items-center gap-3 border-b px-4 py-2 text-sm",
        className
      )}
    >
      <Checkbox
        id={id}
        aria-describedby={hint ? hintId : undefined}
        checked={all || (selected > 0 && "indeterminate")}
        onCheckedChange={(v) => onCheckedChange(v === true)}
        // ≥ 40 px touch target without changing the vendored look
        className="relative shrink-0 after:absolute after:-inset-3 after:content-['']"
      />
      <span className="flex min-w-0 flex-col">
        <label htmlFor={id} className="cursor-pointer font-medium">
          {label}
        </label>
        {hint && (
          <span id={hintId} className="text-xs text-muted-foreground">
            {hint}
          </span>
        )}
      </span>
    </div>
  )
}
