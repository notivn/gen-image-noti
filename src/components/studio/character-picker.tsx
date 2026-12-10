"use client"

// Character picker for "Ghép UGC", shown inside the "Nhân vật" picker dialog of /studio: search (name / labels, accents
// ignored) + label chips, then a dense grid of square photos with the name on the photo (no empty caption blocks), the
// "Tải nhân vật mới" tile first (picked: the upload panel opens above the grid, in view). The dialog scrolls, so every tile is shown. Each photo can be zoomed (the character's
// sample photos), a one-off upload has an optional "Lưu vào Kho". Empty Kho: upload + link to the Kho.
// kind="background": the same picker for the optional "Ảnh nền" (a "Không dùng ảnh nền" tile first, value null = none,
// no empty-state block since the section is optional).
import * as React from "react"
import Link from "next/link"
import {
  ImageAdd01Icon,
  ImageNotFound01Icon,
  Tick02Icon,
  UserAdd01Icon,
  UserGroupIcon,
  ZoomInAreaIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { EmptyState } from "@/components/app"
import { ZoomableImage } from "@/components/media"
import { SearchTagFilter } from "@/components/tag-filter/search-tag-filter"
import { ImageUploadField, type UploadedImage } from "@/components/upload"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { common } from "@/lib/i18n/vi/common"
import { studio } from "@/lib/i18n/vi/studio"
import { filterItems, tagCounts } from "@/lib/tag-filter"
import type { StudioCharacter } from "@/server/generation/studio-data"

export type PickerKind = "character" | "background"

const textsOf = (kind: PickerKind) =>
  kind === "background" ? studio.backgrounds : studio.characters

/** below this many characters the search box is not worth its space */
const SEARCH_FROM = 6

export type CharacterChoice =
  | { kind: "library"; id: string }
  | { kind: "upload"; image: UploadedImage | null }
  | null

export function CharacterPicker({
  characters,
  value,
  onChange,
  saveToLibrary,
  onSaveToLibraryChange,
  name,
  onNameChange,
  maxEdge,
  onUploadingChange,
  invalid,
  describedBy,
  kind = "character",
}: {
  characters: StudioCharacter[]
  value: CharacterChoice
  onChange: (v: CharacterChoice) => void
  saveToLibrary: boolean
  onSaveToLibraryChange: (v: boolean) => void
  name: string
  onNameChange: (v: string) => void
  maxEdge: number
  onUploadingChange: (uploading: boolean) => void
  invalid?: boolean
  describedBy?: string
  /** Nhân vật (default, required) or Ảnh nền (optional: null = none) */
  kind?: PickerKind
}) {
  const t = textsOf(kind)
  const isBackground = kind === "background"
  const uploading = value?.kind === "upload"
  const selectedId = value?.kind === "library" ? value.id : null
  const [query, setQuery] = React.useState("")
  const [tags, setTags] = React.useState<string[]>([])

  const chipTags = React.useMemo(() => tagCounts(characters), [characters])
  const filtered = React.useMemo(
    () => filterItems(characters, query, tags),
    [characters, query, tags]
  )
  const filtering = query.trim() !== "" || tags.length > 0

  return (
    <div className="flex flex-col gap-3">
      {characters.length >= SEARCH_FROM && (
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
      {!isBackground && characters.length === 0 && !uploading && (
        <EmptyState
          bordered
          icon={UserGroupIcon}
          title={t.emptyTitle}
          description={t.emptyDescription}
          className="rounded-2xl p-4 md:p-5"
          action={
            <Button asChild variant="outline" className="pointer-coarse:h-10">
              <Link href="/assets?tab=characters">{t.openLibrary}</Link>
            </Button>
          }
        />
      )}
      {uploading && (
        <div className="flex flex-col gap-3 rounded-2xl bg-muted/40 p-3 ring-1 ring-foreground/5">
          <ImageUploadField
            id={`studio-${kind}-upload`}
            kind={kind}
            label={t.oneOff}
            value={value.image}
            onChange={(image) => onChange({ kind: "upload", image })}
            maxEdge={maxEdge}
            onUploadingChange={onUploadingChange}
          />
          {value.image && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label
                htmlFor={`studio-${kind}-save`}
                className="flex min-h-11 flex-1 cursor-pointer items-center justify-between gap-3 rounded-xl bg-card px-3 py-2 ring-1 ring-foreground/10"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-medium">
                    {t.saveToLibrary}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {t.saveToLibraryHint}
                  </span>
                </span>
                <Switch
                  id={`studio-${kind}-save`}
                  checked={saveToLibrary}
                  onCheckedChange={onSaveToLibraryChange}
                />
              </label>
              {saveToLibrary && (
                <Field className="flex-1">
                  <FieldLabel htmlFor={`studio-${kind}-name`}>
                    {t.newName}
                  </FieldLabel>
                  <Input
                    id={`studio-${kind}-name`}
                    value={name}
                    maxLength={80}
                    placeholder={t.newNamePlaceholder}
                    onChange={(e) => onNameChange(e.target.value)}
                    className="h-10"
                  />
                </Field>
              )}
            </div>
          )}
        </div>
      )}
      <div
        role="radiogroup"
        aria-label={
          isBackground ? studio.sections.background : studio.sections.character
        }
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="grid grid-cols-3 gap-2 min-[420px]:grid-cols-4 sm:grid-cols-5 md:grid-cols-6"
      >
        {isBackground && (
          <button
            type="button"
            role="radio"
            aria-checked={value === null}
            onClick={() => onChange(null)}
            className={cn(
              "flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border p-1.5 text-center text-xs leading-4 font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              value === null
                ? "border-brand-red/60 bg-brand-red/5 text-brand-ink"
                : "border-border bg-muted/30 text-muted-foreground hover:text-foreground"
            )}
          >
            <HugeiconsIcon
              icon={ImageNotFound01Icon}
              strokeWidth={2}
              className="size-5"
              aria-hidden
            />
            {studio.backgrounds.none}
          </button>
        )}
        <button
          type="button"
          role="radio"
          aria-checked={uploading}
          onClick={() => onChange({ kind: "upload", image: null })}
          className={cn(
            "flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed p-1.5 text-center text-xs leading-4 font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
            uploading
              ? "border-brand-red/60 bg-brand-red/5 text-brand-ink"
              : "border-border bg-muted/30 text-muted-foreground hover:text-foreground"
          )}
        >
          <HugeiconsIcon
            icon={isBackground ? ImageAdd01Icon : UserAdd01Icon}
            strokeWidth={2}
            className="size-5"
            aria-hidden
          />
          {t.upload}
        </button>
        {filtered.map((c) => (
          <CharacterTile
            key={c.id}
            character={c}
            kind={kind}
            selected={c.id === selectedId}
            onSelect={() => onChange({ kind: "library", id: c.id })}
          />
        ))}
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
    </div>
  )
}

function CharacterTile({
  character: c,
  kind,
  selected,
  onSelect,
}: {
  character: StudioCharacter
  kind: PickerKind
  selected: boolean
  onSelect: () => void
}) {
  const t = textsOf(kind)
  // the lightbox shows every sample photo (pose) of the character
  const gallery = c.imageIds.map((id, i) => ({
    src: `/api/media/${id}`,
    alt: `${t.alt(c.name)} ${i + 1}`,
    ...(i === 0
      ? { width: c.width ?? undefined, height: c.height ?? undefined }
      : {}),
  }))
  return (
    <div className="relative">
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        aria-label={
          c.imageCount > 1
            ? `${t.alt(c.name)}, ${t.poses(c.imageCount)}`
            : t.alt(c.name)
        }
        title={c.tags.length ? `${c.name} - ${c.tags.join(", ")}` : c.name}
        onClick={onSelect}
        className={cn(
          "relative block aspect-square w-full overflow-hidden rounded-xl bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
          selected ? "ring-2 ring-brand-red/80" : "ring-1 ring-foreground/10"
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- authenticated media URL */}
        <img
          src={`/api/media/${c.assetId}`}
          alt=""
          loading="lazy"
          className="size-full object-cover"
        />
        <span className="absolute inset-x-0 bottom-0 flex flex-col bg-linear-to-t from-black/75 via-black/40 to-transparent px-1.5 pt-5 pb-1 text-left text-white">
          <span className="line-clamp-2 text-xs leading-4 font-medium break-words">
            {c.name}
          </span>
          {c.imageCount > 1 && (
            <span className="text-[11px] leading-4 tabular-nums opacity-85">
              {t.poses(c.imageCount)}
            </span>
          )}
        </span>
      </button>
      {selected && (
        <span
          aria-hidden
          className="pointer-events-none absolute top-1.5 left-1.5 flex size-6 items-center justify-center rounded-full bg-linear-135 from-primary-from to-primary-to text-white shadow"
        >
          <HugeiconsIcon
            icon={Tick02Icon}
            strokeWidth={3}
            className="size-3.5"
          />
        </span>
      )}
      <ZoomableImage
        images={gallery}
        label={studio.upload.previewAlt(c.name)}
        className="absolute top-0 right-0 flex size-10 items-center justify-center rounded-full"
      >
        <span className="flex size-7 items-center justify-center rounded-full bg-background/85 shadow-sm ring-1 ring-foreground/10 pointer-coarse:size-8">
          <HugeiconsIcon
            icon={ZoomInAreaIcon}
            strokeWidth={2}
            className="size-3.5"
            aria-hidden
          />
        </span>
      </ZoomableImage>
    </div>
  )
}
