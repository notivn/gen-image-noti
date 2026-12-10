"use client"

// Number of images (1-20, or a lower `max`: "Tạo thêm ảnh" into a nearly full batch): - / value / + stepper with 44px
// targets + quick chips 1 / 4 / 8 / 12 / 20 (those above `max` hidden).
// The input keeps what is typed (it may be empty or out of range for a moment); a valid number updates the form
// right away, anything else is clamped / restored on blur or Enter.
import * as React from "react"
import { Add01Icon, MinusSignIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { studio } from "@/lib/i18n/vi/studio"
import {
  BATCH_COUNT_MAX,
  BATCH_COUNT_MIN,
  QUICK_COUNTS,
} from "@/lib/schemas/generation"

const t = studio.count

export function CountPicker({
  id,
  value,
  onChange,
  max: maxProp = BATCH_COUNT_MAX,
  layout = "panel",
}: {
  id: string
  value: number
  onChange: (n: number) => void
  /** upper bound (<= 20) */
  max?: number
  /** panel: stacked from lg (narrow settings column); inline: one row from sm (dialogs) */
  layout?: "panel" | "inline"
}) {
  const max = Math.max(BATCH_COUNT_MIN, Math.min(BATCH_COUNT_MAX, maxProp))
  const quick = QUICK_COUNTS.filter((n) => n <= max)
  const set = (n: number) =>
    onChange(Math.min(max, Math.max(BATCH_COUNT_MIN, Math.round(n))))
  // text being typed; null = show `value`
  const [draft, setDraft] = React.useState<string | null>(null)
  function commit() {
    if (draft === null) return
    const n = Number(draft)
    if (draft.trim() !== "" && Number.isFinite(n)) set(n)
    setDraft(null)
  }
  return (
    // from lg the picker sits in the narrow settings panel: stepper above the quick chips
    <div
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4",
        layout === "panel" && "lg:flex-col lg:items-start lg:gap-3"
      )}
    >
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          className="size-11"
          aria-label={t.decrease}
          onClick={() => {
            setDraft(null)
            set(value - 1)
          }}
          disabled={value <= BATCH_COUNT_MIN}
        >
          <HugeiconsIcon icon={MinusSignIcon} strokeWidth={2} aria-hidden />
        </Button>
        <input
          id={id}
          aria-label={t.input}
          type="number"
          inputMode="numeric"
          min={BATCH_COUNT_MIN}
          max={max}
          value={draft ?? String(value)}
          onChange={(e) => {
            const raw = e.target.value
            setDraft(raw)
            const n = Number(raw)
            if (
              raw !== "" &&
              Number.isInteger(n) &&
              n >= BATCH_COUNT_MIN &&
              n <= max
            )
              onChange(n)
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              commit()
            }
          }}
          className="h-11 w-16 rounded-xl border border-input bg-transparent text-center text-lg font-semibold tabular-nums outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20 dark:bg-input/30 [&::-webkit-inner-spin-button]:appearance-none"
        />
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          className="size-11"
          aria-label={t.increase}
          onClick={() => {
            setDraft(null)
            set(value + 1)
          }}
          disabled={value >= max}
        >
          <HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden />
        </Button>
      </div>
      <div role="group" aria-label={t.quick} className="flex flex-wrap gap-1.5">
        {quick.map((n) => (
          <Button
            key={n}
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={value === n}
            onClick={() => {
              setDraft(null)
              set(n)
            }}
            className={cn(
              "h-10 min-w-11 tabular-nums sm:h-9",
              value === n &&
                "border-brand-red/40 bg-brand-red/10 text-brand-ink hover:bg-brand-red/15"
            )}
          >
            {n}
          </Button>
        ))}
      </div>
    </div>
  )
}
