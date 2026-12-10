"use client"

// Labels of a character: tick from the catalog (Quản lý nhãn) as toggle chips, or type new ones ("nữ, 25 tuổi" +
// Thêm / Enter). New labels are only local until the character is saved (the server adds them to the catalog then).
// Selected ones come first so the choice stays visible; at most `max`.
import * as React from "react"
import { PlusSignIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { assets as tAssets } from "@/lib/i18n/vi/assets"
import { splitTagInput } from "@/lib/schemas/assets"
import { foldText } from "@/lib/tag-filter"

const t = tAssets.tags

export function TagPicker({
  id,
  options,
  value,
  onChange,
  max,
  invalid,
}: {
  id: string
  /** catalog names */
  options: readonly string[]
  value: readonly string[]
  onChange: (tags: string[]) => void
  max: number
  invalid?: boolean
}) {
  const [draft, setDraft] = React.useState("")
  const [note, setNote] = React.useState<string | null>(null)
  const has = (list: readonly string[], tag: string) =>
    list.some((x) => foldText(x) === foldText(tag))

  // catalog + labels already on the character that are not in the catalog (yet)
  const all = React.useMemo(() => {
    const out = [...options]
    for (const v of value) if (!has(out, v)) out.push(v)
    return out
  }, [options, value])

  const toggle = (tag: string) => {
    setNote(null)
    if (has(value, tag))
      return onChange(value.filter((v) => foldText(v) !== foldText(tag)))
    if (value.length >= max) return setNote(t.maxReached(max))
    onChange([...value, tag])
  }

  const addDraft = () => {
    const typed = splitTagInput(draft)
    if (!typed.length) return
    const next = [...value]
    let dropped = false
    for (const raw of typed) {
      // a typed label that exists in the catalog takes the catalog spelling
      const tag = all.find((o) => foldText(o) === foldText(raw)) ?? raw
      if (has(next, tag)) continue
      if (next.length >= max) {
        dropped = true
        continue
      }
      next.push(tag)
    }
    onChange(next)
    setDraft("")
    setNote(dropped ? t.maxReached(max) : null)
  }

  const ordered = [
    ...all.filter((o) => has(value, o)),
    ...all.filter((o) => !has(value, o)),
  ]

  return (
    <div className="flex flex-col gap-2">
      {ordered.length > 0 && (
        <div
          role="group"
          aria-label={t.pickLabel}
          className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto"
        >
          {ordered.map((tag) => {
            const on = has(value, tag)
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(tag)}
                className={cn(
                  "inline-flex h-8 items-center gap-1 rounded-full border px-3 text-[13px] font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:h-10",
                  on
                    ? "border-brand-red/50 bg-brand-red/10 text-brand-ink"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                )}
              >
                {on && (
                  <HugeiconsIcon
                    icon={Tick02Icon}
                    strokeWidth={2.5}
                    className="size-3.5"
                    aria-hidden
                  />
                )}
                {tag}
              </button>
            )
          })}
        </div>
      )}
      <div className="flex gap-2">
        <Input
          id={id}
          value={draft}
          placeholder={t.newPlaceholder}
          autoComplete="off"
          aria-invalid={invalid || undefined}
          className="h-10 sm:h-9"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              addDraft()
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="h-10 shrink-0 sm:h-9"
          disabled={!draft.trim()}
          onClick={addDraft}
        >
          <HugeiconsIcon
            icon={PlusSignIcon}
            strokeWidth={2}
            data-icon="inline-start"
            aria-hidden
          />
          {t.add}
        </Button>
      </div>
      <p className="text-[13px] text-muted-foreground" aria-live="polite">
        {note ?? `${t.pickHint} ${t.selected(value.length, max)}`}
      </p>
    </div>
  )
}
