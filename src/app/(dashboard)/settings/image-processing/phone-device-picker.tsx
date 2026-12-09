"use client"

// Phone picker of /settings/image-processing: "Tất cả điện thoại" (stored as null = every phone, also future ones) or
// a hand-picked list, shown as toggle chips grouped by brand (>= 40 px touch targets, wraps on phones).
import { Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { SwitchTile } from "@/components/app"
import { Button } from "@/components/ui/button"
import { settings } from "@/lib/i18n/vi/settings"

const t = settings.imageProcessing.devices

export interface PhoneDeviceOption {
  id: string
  label: string
  make: string
}

export function PhoneDevicePicker({
  options,
  value,
  onChange,
  error,
}: {
  options: readonly PhoneDeviceOption[]
  /** null = every phone */
  value: string[] | null
  onChange: (next: string[] | null) => void
  error?: string
}) {
  const all = value === null
  const selected = new Set(value ?? options.map((o) => o.id))
  const brands = [...new Set(options.map((o) => o.make))]

  const setSelected = (next: Set<string>) =>
    onChange(options.filter((o) => next.has(o.id)).map((o) => o.id))

  const toggle = (id: string) => {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelected(next)
  }

  return (
    <div className="flex flex-col gap-4">
      <SwitchTile
        id="ip-phoneDevices-all"
        label={t.all}
        description={t.allHint}
        checked={all}
        // switching "all" off starts from every phone selected: the admin then removes the ones to skip
        onCheckedChange={(on) => onChange(on ? null : options.map((o) => o.id))}
      />
      <fieldset
        disabled={all}
        aria-describedby="ip-phoneDevices-count"
        className={cn("flex flex-col gap-4", all && "opacity-60")}
      >
        <legend className="sr-only">{t.title}</legend>
        {brands.map((brand) => {
          const items = options.filter((o) => o.make === brand)
          const brandName = t.brands[brand] ?? brand
          const allOn = items.every((o) => selected.has(o.id))
          return (
            <div
              key={brand}
              role="group"
              aria-label={t.groupLabel(brandName)}
              className="flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-muted-foreground">
                  {brandName}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 text-[13px] pointer-coarse:h-10"
                  onClick={() => {
                    const next = new Set(selected)
                    for (const o of items) {
                      if (allOn) next.delete(o.id)
                      else next.add(o.id)
                    }
                    setSelected(next)
                  }}
                >
                  {allOn ? t.clearBrand(brandName) : t.selectBrand(brandName)}
                </Button>
              </div>
              <ul className="flex flex-wrap gap-2">
                {items.map((o) => {
                  const on = selected.has(o.id)
                  return (
                    <li key={o.id}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(o.id)}
                        className={cn(
                          "inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed",
                          on
                            ? "border-brand-red/30 bg-brand-red/10 font-medium text-brand-ink"
                            : "bg-card text-muted-foreground hover:bg-muted/60"
                        )}
                      >
                        {on && (
                          <HugeiconsIcon
                            icon={Tick02Icon}
                            strokeWidth={2.25}
                            className="size-4"
                            aria-hidden
                          />
                        )}
                        {o.label}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </fieldset>
      <p
        id="ip-phoneDevices-count"
        className="text-[13px] text-muted-foreground"
        aria-live="polite"
      >
        {t.selected(selected.size, options.length)}. {t.noGps}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive-strong">
          {error}
        </p>
      )}
    </div>
  )
}
