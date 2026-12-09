"use client"

// Character picker for "Ghép UGC": square thumbnails of the Kho (pick one; each can be zoomed) or a one-off upload
// with an optional "Lưu vào Kho". Empty Kho: upload stays available + link to the Kho.
import * as React from "react"
import Link from "next/link"
import {
  ZoomInAreaIcon,
  Tick02Icon,
  UserAdd01Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { EmptyState } from "@/components/app"
import { ZoomableImage } from "@/components/media"
import { ImageUploadField, type UploadedImage } from "@/components/upload"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { studio } from "@/lib/i18n/vi/studio"
import type { StudioCharacter } from "@/server/generation/studio-data"

const t = studio.characters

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
}) {
  const uploading = value?.kind === "upload"
  const gallery = React.useMemo(
    () =>
      characters.map((c) => ({
        src: `/api/media/${c.assetId}`,
        alt: t.alt(c.name),
        width: c.width ?? undefined,
        height: c.height ?? undefined,
      })),
    [characters]
  )

  return (
    <div className="flex flex-col gap-4">
      {characters.length === 0 && !uploading && (
        <EmptyState
          bordered
          icon={UserGroupIcon}
          title={t.emptyTitle}
          description={t.emptyDescription}
          className="rounded-2xl p-5 md:p-6"
          action={
            <Button asChild variant="outline" className="pointer-coarse:h-10">
              <Link href="/assets?tab=characters">{t.openLibrary}</Link>
            </Button>
          }
        />
      )}
      <div
        role="radiogroup"
        aria-label={studio.sections.character}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 xl:grid-cols-5"
      >
        <button
          type="button"
          role="radio"
          aria-checked={uploading}
          onClick={() => onChange({ kind: "upload", image: null })}
          className={cn(
            "flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed p-2 text-center text-[13px] font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
            uploading
              ? "border-brand-red/60 bg-brand-red/5 text-brand-ink"
              : "border-border bg-muted/30 text-muted-foreground hover:text-foreground"
          )}
        >
          <HugeiconsIcon
            icon={UserAdd01Icon}
            strokeWidth={2}
            className="size-5"
            aria-hidden
          />
          {t.upload}
        </button>
        {characters.map((c, i) => {
          const selected = value?.kind === "library" && value.id === c.id
          return (
            <div key={c.id} className="relative">
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={t.alt(c.name)}
                onClick={() => onChange({ kind: "library", id: c.id })}
                className={cn(
                  "block w-full overflow-hidden rounded-2xl bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  selected
                    ? "ring-2 ring-brand-red/80"
                    : "ring-1 ring-foreground/10"
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- authenticated media URL */}
                <img
                  src={`/api/media/${c.assetId}`}
                  alt=""
                  loading="lazy"
                  className="aspect-square w-full object-cover"
                />
                <span className="line-clamp-2 min-h-11 px-2 py-1.5 text-left text-xs leading-4 font-medium break-words">
                  {c.name}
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
                index={i}
                label={studio.upload.previewAlt(c.name)}
                className="absolute top-0.5 right-0.5 flex size-10 items-center justify-center rounded-full"
              >
                <span className="flex size-8 items-center justify-center rounded-full bg-background/85 shadow-sm ring-1 ring-foreground/10 pointer-coarse:size-10">
                  <HugeiconsIcon
                    icon={ZoomInAreaIcon}
                    strokeWidth={2}
                    className="size-4"
                    aria-hidden
                  />
                </span>
              </ZoomableImage>
            </div>
          )
        })}
      </div>

      {uploading && (
        <div className="flex flex-col gap-4 rounded-2xl bg-muted/40 p-3 ring-1 ring-foreground/5">
          <ImageUploadField
            id="studio-character-upload"
            kind="character"
            label={t.oneOff}
            value={value.image}
            onChange={(image) => onChange({ kind: "upload", image })}
            maxEdge={maxEdge}
            onUploadingChange={onUploadingChange}
          />
          {value.image && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label
                htmlFor="studio-character-save"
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
                  id="studio-character-save"
                  checked={saveToLibrary}
                  onCheckedChange={onSaveToLibraryChange}
                />
              </label>
              {saveToLibrary && (
                <Field className="flex-1">
                  <FieldLabel htmlFor="studio-character-name">
                    {t.newName}
                  </FieldLabel>
                  <Input
                    id="studio-character-name"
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
    </div>
  )
}
