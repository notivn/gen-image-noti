"use client"

// Number of images (1-20): - / value / + stepper with 44px targets + quick chips 1 / 4 / 8 / 12 / 20.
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
}: {
  id: string
  value: number
  onChange: (n: number) => void
}) {
  const set = (n: number) =>
    onChange(
      Math.min(BATCH_COUNT_MAX, Math.max(BATCH_COUNT_MIN, Math.round(n)))
    )
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          className="size-11"
          aria-label={t.decrease}
          onClick={() => set(value - 1)}
          disabled={value <= BATCH_COUNT_MIN}
        >
          <HugeiconsIcon icon={MinusSignIcon} strokeWidth={2} aria-hidden />
        </Button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={BATCH_COUNT_MIN}
          max={BATCH_COUNT_MAX}
          value={value}
          onChange={(e) => {
            const n = Number(e.target.value)
            if (Number.isFinite(n) && e.target.value !== "") set(n)
          }}
          className="h-11 w-16 rounded-xl border border-input bg-transparent text-center text-lg font-semibold tabular-nums outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20 dark:bg-input/30 [&::-webkit-inner-spin-button]:appearance-none"
        />
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          className="size-11"
          aria-label={t.increase}
          onClick={() => set(value + 1)}
          disabled={value >= BATCH_COUNT_MAX}
        >
          <HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden />
        </Button>
      </div>
      <div role="group" aria-label={t.quick} className="flex flex-wrap gap-1.5">
        {QUICK_COUNTS.map((n) => (
          <Button
            key={n}
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={value === n}
            onClick={() => set(n)}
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
