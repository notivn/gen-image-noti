"use client"

// Search box + label chips for a short client-side list (Kho -> Nhân vật, studio character / template pickers).
// Phone: search on top, chips in one horizontally scrolling row (no wrapping into a tall block); desktop: same row
// layout, chips wrap. Chips are toggle buttons (aria-pressed), every selected label must match (lib/tag-filter.ts).
// Controlled: the parent keeps `query` / `selected` and filters its own items.
import * as React from "react"
import { Cancel01Icon, Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { common } from "@/lib/i18n/vi/common"
import { foldText } from "@/lib/tag-filter"

const t = common.tagFilter

export interface TagOption {
  tag: string
  count?: number
}

export function SearchTagFilter({
  query,
  onQueryChange,
  tags,
  selected,
  onSelectedChange,
  searchPlaceholder,
  searchLabel,
  className,
  wrapTags = false,
}: {
  query: string
  onQueryChange: (q: string) => void
  tags: readonly TagOption[]
  selected: readonly string[]
  onSelectedChange: (tags: string[]) => void
  searchPlaceholder: string
  searchLabel: string
  className?: string
  /** wrap the chips on wide screens instead of scrolling */
  wrapTags?: boolean
}) {
  const isOn = (tag: string) =>
    selected.some((s) => foldText(s) === foldText(tag))
  const toggle = (tag: string) =>
    onSelectedChange(
      isOn(tag)
        ? selected.filter((s) => foldText(s) !== foldText(tag))
        : [...selected, tag]
    )

  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      <InputGroup className="h-10">
        <InputGroupAddon>
          <HugeiconsIcon icon={Search01Icon} strokeWidth={2} aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          inputMode="search"
          enterKeyHint="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            // Enter must not submit the surrounding form (studio)
            if (e.key === "Enter") e.preventDefault()
          }}
          placeholder={searchPlaceholder}
          aria-label={searchLabel}
          className="text-base sm:text-sm [&::-webkit-search-cancel-button]:appearance-none"
        />
        {query && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              aria-label={t.clearSearch}
              className="pointer-coarse:-mr-1 pointer-coarse:size-10"
              onClick={() => onQueryChange("")}
            >
              <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
      {tags.length > 0 && (
        <div
          role="group"
          aria-label={t.tagsLabel}
          className={cn(
            "-mx-1 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-1 py-0.5",
            wrapTags && "md:flex-wrap md:overflow-visible"
          )}
        >
          <Chip
            on={selected.length === 0}
            onClick={() => onSelectedChange([])}
            label={t.all}
          />
          {tags.map((o) => (
            <Chip
              key={o.tag}
              on={isOn(o.tag)}
              onClick={() => toggle(o.tag)}
              label={o.tag}
              count={o.count}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function Chip({
  on,
  onClick,
  label,
  count,
}: {
  on: boolean
  onClick: () => void
  label: string
  count?: number
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:h-10",
        on
          ? "border-brand-red/50 bg-brand-red/10 text-brand-ink"
          : "border-border bg-background text-muted-foreground hover:text-foreground"
      )}
    >
      {label}
      {count !== undefined && (
        <span className="text-xs tabular-nums opacity-70">{count}</span>
      )}
    </button>
  )
}
