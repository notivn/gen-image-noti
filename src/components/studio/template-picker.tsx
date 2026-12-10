"use client"

// Prompt template picker (product.md §4.1), shown inside the "Prompt mẫu" picker dialog of /studio: search (name,
// description, labels; accents ignored) + label chips (giới tính, ngành hàng, cách dùng), then compact cards: one
// column on phones, 2-3 on wider screens. Templates the user starred come first under "Đã gắn sao" (a star button on
// every card toggles it; the order is kept per user on the server). Each card: name, one-line description, labels and
// variation count; preview image (zoom), star and "Xem prompt" (icon buttons) on the right. "Xem prompt" opens the
// (read-only) template: Vietnamese description and the variation list first, the full English prompt collapsed below.
import * as React from "react"
import {
  ArrowDown01Icon,
  StarIcon,
  Tick02Icon,
  ViewIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { ZoomableImage } from "@/components/media"
import { SearchTagFilter } from "@/components/tag-filter/search-tag-filter"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { common } from "@/lib/i18n/vi/common"
import { studio } from "@/lib/i18n/vi/studio"
import { sortPromptTags } from "@/lib/prompt-tags"
import { filterItems, tagCounts } from "@/lib/tag-filter"
import type { StudioTemplate } from "@/server/generation/studio-data"

const t = studio.templates

/** below this many templates the search box is not worth its space */
const SEARCH_FROM = 7

export function TemplatePicker({
  templates,
  value,
  onChange,
  onToggleStar,
  allowNone,
  invalid,
  describedBy,
}: {
  /** starred first (getStudioData sorts them) */
  templates: StudioTemplate[]
  value: string | null
  onChange: (id: string | null) => void
  onToggleStar?: (id: string, starred: boolean) => void
  /** compose: "Không dùng mẫu" card */
  allowNone?: boolean
  invalid?: boolean
  describedBy?: string
}) {
  const [viewing, setViewing] = React.useState<StudioTemplate | null>(null)
  const [query, setQuery] = React.useState("")
  const [tags, setTags] = React.useState<string[]>([])

  const chipTags = React.useMemo(
    () => sortPromptTags(tagCounts(templates)),
    [templates]
  )
  const filtered = React.useMemo(
    () =>
      filterItems(
        templates.map((x) => ({ ...x, text: x.description })),
        query,
        tags
      ),
    [templates, query, tags]
  )
  const filtering = query.trim() !== "" || tags.length > 0
  const starred = filtered.filter((x) => x.starred)
  const rest = filtered.filter((x) => !x.starred)
  // group headings only when both groups have something to show
  const grouped = starred.length > 0 && rest.length > 0

  const card = (tpl: StudioTemplate | null) => {
    const id = tpl?.id ?? null
    const selected = value === id
    return (
      <div
        key={id ?? "none"}
        className={cn(
          "relative flex items-stretch overflow-hidden rounded-xl bg-card ring-1 transition-shadow",
          selected
            ? "ring-2 ring-brand-red/70"
            : "ring-foreground/10 hover:ring-foreground/20"
        )}
      >
        <button
          type="button"
          role="radio"
          aria-checked={selected}
          onClick={() => onChange(id)}
          className="flex min-h-14 min-w-0 flex-1 items-start gap-2.5 p-2.5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          <span
            aria-hidden
            className={cn(
              "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ring-1",
              selected
                ? "bg-linear-135 from-primary-from to-primary-to text-white ring-transparent"
                : "ring-border"
            )}
          >
            {selected && (
              <HugeiconsIcon
                icon={Tick02Icon}
                strokeWidth={3}
                className="size-3"
              />
            )}
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm leading-5 font-semibold">
              {tpl ? tpl.name : t.none}
            </span>
            {tpl?.description && (
              <span className="line-clamp-2 text-[13px] leading-5 text-muted-foreground">
                {tpl.description}
              </span>
            )}
            {tpl && (
              <span className="line-clamp-1 text-xs leading-4 text-muted-foreground/90">
                {[
                  ...tpl.tags,
                  t.variations(tpl.variationCount),
                  ...(tpl.active ? [] : [t.inactive]),
                ].join(" · ")}
              </span>
            )}
          </span>
        </button>
        {tpl && (
          <div className="flex shrink-0 flex-col items-center gap-0.5 py-1 pr-1">
            {onToggleStar && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={cn(
                  "size-9 pointer-coarse:size-10",
                  tpl.starred
                    ? "text-warning hover:text-warning"
                    : "text-muted-foreground"
                )}
                aria-pressed={tpl.starred}
                aria-label={tpl.starred ? t.unstar(tpl.name) : t.star(tpl.name)}
                title={t.starHint}
                onClick={() => onToggleStar(tpl.id, !tpl.starred)}
              >
                <HugeiconsIcon
                  icon={StarIcon}
                  strokeWidth={2}
                  aria-hidden
                  className={cn(tpl.starred && "[&_path]:fill-current")}
                />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9 text-muted-foreground pointer-coarse:size-10"
              aria-label={`${t.viewPrompt}: ${tpl.name}`}
              title={t.viewPrompt}
              onClick={() => setViewing(tpl)}
            >
              <HugeiconsIcon icon={ViewIcon} strokeWidth={2} aria-hidden />
            </Button>
            {tpl.previewAssetId && (
              <ZoomableImage
                images={[
                  {
                    src: `/api/media/${tpl.previewAssetId}`,
                    alt: t.previewAlt(tpl.name),
                  },
                ]}
                className="size-10 shrink-0 overflow-hidden rounded-lg"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- authenticated media URL */}
                <img
                  src={`/api/media/${tpl.previewAssetId}`}
                  alt={t.previewAlt(tpl.name)}
                  loading="lazy"
                  className="size-10 object-cover"
                />
              </ZoomableImage>
            )}
          </div>
        )}
      </div>
    )
  }

  const heading = (text: string, count: number) => (
    <p
      aria-hidden
      className="col-span-full flex items-center gap-1.5 pt-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
    >
      {text}
      <span className="font-normal tabular-nums">({count})</span>
    </p>
  )

  return (
    <div className="flex flex-col gap-3">
      {templates.length >= SEARCH_FROM && (
        <SearchTagFilter
          query={query}
          onQueryChange={setQuery}
          tags={chipTags}
          selected={tags}
          onSelectedChange={setTags}
          searchPlaceholder={t.searchPlaceholder}
          searchLabel={t.searchLabel}
        />
      )}
      <div
        role="radiogroup"
        aria-label={studio.sections.template}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
      >
        {/* "Không dùng mẫu" stays first while nothing is being searched */}
        {allowNone && !filtering && card(null)}
        {grouped && heading(t.starredGroup, starred.length)}
        {starred.map(card)}
        {grouped && heading(t.allGroup, rest.length)}
        {rest.map(card)}
      </div>
      {filtering && filtered.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/40 px-3 py-2">
          <p className="text-[13px] text-muted-foreground">
            {common.tagFilter.noMatch}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="pointer-coarse:h-10"
            onClick={() => {
              setQuery("")
              setTags([])
            }}
          >
            {common.tagFilter.resetFilters}
          </Button>
        </div>
      )}

      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="sm:max-w-lg">
          {viewing && (
            <>
              <DialogHeader>
                <DialogTitle>{t.promptDialogTitle(viewing.name)}</DialogTitle>
                {viewing.description && (
                  <DialogDescription>{viewing.description}</DialogDescription>
                )}
              </DialogHeader>
              {viewing.previewAssetId && (
                <ZoomableImage
                  images={[
                    {
                      src: `/api/media/${viewing.previewAssetId}`,
                      alt: t.previewAlt(viewing.name),
                    },
                  ]}
                  className="overflow-hidden rounded-xl"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- authenticated media URL */}
                  <img
                    src={`/api/media/${viewing.previewAssetId}`}
                    alt={t.previewAlt(viewing.name)}
                    className="max-h-56 w-full object-cover"
                  />
                </ZoomableImage>
              )}
              <div className="-mx-1 flex max-h-[55dvh] flex-col gap-4 overflow-y-auto px-1">
                <section className="flex flex-col gap-2">
                  <div>
                    <h3 className="text-sm font-semibold">
                      {t.promptVariationsTitle}{" "}
                      <span className="font-normal text-muted-foreground tabular-nums">
                        ({viewing.variationCount})
                      </span>
                    </h3>
                    <p className="text-[13px] text-muted-foreground">
                      {viewing.variationCount > 0
                        ? t.promptVariationsHint
                        : t.promptNoVariations}
                    </p>
                  </div>
                  {viewing.variations.length > 0 && (
                    <ol className="flex list-decimal flex-col gap-1.5 rounded-xl bg-muted/60 py-3 pr-3 pl-8 text-[13px] leading-5 marker:text-muted-foreground marker:tabular-nums">
                      {viewing.variations.map((v, i) => (
                        <li key={i} lang="en">
                          {v}
                        </li>
                      ))}
                    </ol>
                  )}
                  <p className="text-[13px] text-muted-foreground">
                    {t.defaultCount(viewing.defaultCount)}
                  </p>
                </section>
                <Collapsible>
                  <CollapsibleTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className="group w-full justify-between pointer-coarse:h-10"
                    >
                      {t.promptFull}
                      <HugeiconsIcon
                        icon={ArrowDown01Icon}
                        strokeWidth={2}
                        aria-hidden
                        className="transition-transform group-data-[state=open]:rotate-180"
                      />
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <pre
                      lang="en"
                      className="mt-2 rounded-xl bg-muted p-3 font-mono text-[13px] leading-5 whitespace-pre-wrap"
                    >
                      {viewing.body}
                    </pre>
                  </CollapsibleContent>
                </Collapsible>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
