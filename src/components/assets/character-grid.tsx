"use client"

// Kho -> Nhân vật: the Kho workspace (kho-layout.tsx): filters (search, label chips, Quản lý nhãn) + the results with
// a square photo grid of flat tiles (2 columns on phones, as many columns as fit on wider screens: khoGridClass),
// cover photo + "N ảnh mẫu" badge.
// A tile opens the shared lightbox with that character's sample photos (swipe between poses). "Dùng để ghép" opens
// the studio in compose mode with the character pre-selected; the creator (or an admin) can edit (name, tags,
// photos) / delete. kind="background" renders Kho -> Ảnh nền with the same grid ("Dùng để tạo ảnh" pre-selects it).
import * as React from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Delete02Icon,
  Edit02Icon,
  MoreVerticalIcon,
  PlusSignIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/app"
import { ImageLightbox } from "@/components/media"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { assets as tAssets } from "@/lib/i18n/vi/assets"
import { common } from "@/lib/i18n/vi/common"

import { SearchTagFilter } from "@/components/tag-filter/search-tag-filter"
import { filterItems, tagCounts } from "@/lib/tag-filter"

import { CharacterDialog } from "./character-dialog"
import { CharacterTagManagerButton } from "./character-tag-manager"
import { KHO_TILE_CLASS, KhoLayout, khoGridClass } from "./kho-layout"
import { khoTexts, studioHrefFor, type KhoKind } from "./kho-kind"
import type { CharacterActions, CharacterItem, CharacterTagItem } from "./types"
import { mediaUrl } from "./upload-file"

/** "Thêm nhân vật" (the page's brand action) + its dialog. */
export function AddCharacterButton({
  actions,
  className,
  maxUploadEdge,
  tagOptions,
  kind = "character",
}: {
  actions: CharacterActions
  kind?: KhoKind
  className?: string
  /** image_processing.maxUploadEdge: photos are downscaled to it in the browser */
  maxUploadEdge?: number
  /** label catalog to tick from */
  tagOptions?: readonly string[]
}) {
  const [open, setOpen] = React.useState(false)
  const t = khoTexts(kind).items
  return (
    <>
      <Button
        variant="brand"
        className={className ?? "h-10 md:h-9"}
        onClick={() => setOpen(true)}
      >
        <HugeiconsIcon
          icon={PlusSignIcon}
          strokeWidth={2}
          data-icon="inline-start"
          aria-hidden
        />
        {t.add}
      </Button>
      <CharacterDialog
        open={open}
        onOpenChange={setOpen}
        character={null}
        actions={actions}
        maxUploadEdge={maxUploadEdge}
        tagOptions={tagOptions}
        kind={kind}
      />
    </>
  )
}

export function CharacterGrid({
  characters: allCharacters,
  tags,
  viewer,
  actions,
  maxUploadEdge,
  kind = "character",
}: {
  characters: CharacterItem[]
  /** label catalog (Quản lý nhãn) */
  tags: CharacterTagItem[]
  viewer: { id: string; role: "admin" | "staff" }
  actions: CharacterActions
  /** image_processing.maxUploadEdge: added photos are downscaled to it in the browser */
  maxUploadEdge?: number
  /** Nhân vật (default) or Ảnh nền */
  kind?: KhoKind
}) {
  const router = useRouter()
  const t = khoTexts(kind).items
  const [query, setQuery] = React.useState("")
  const [selectedTags, setSelectedTags] = React.useState<string[]>([])
  const characters = React.useMemo(
    () => filterItems(allCharacters, query, selectedTags),
    [allCharacters, query, selectedTags]
  )
  const tagOptions = React.useMemo(() => tags.map((x) => x.name), [tags])
  // chips: catalog labels in use, most used first
  const chipTags = React.useMemo(
    () => tagCounts(allCharacters).map(({ tag, count }) => ({ tag, count })),
    [allCharacters]
  )
  // lightbox: the sample photos of one character (swipe between its poses)
  const [lightbox, setLightbox] = React.useState<{
    character: number
    index: number
  } | null>(null)
  // the item stays set while its dialog animates out (only `open` flips), so the closing dialog keeps its title and
  // does not flash the "Thêm nhân vật" form or an empty name
  const [editing, setEditing] = React.useState<CharacterItem | null>(null)
  const [editOpen, setEditOpen] = React.useState(false)
  const [deleting, setDeleting] = React.useState<CharacterItem | null>(null)
  const [deleteOpen, setDeleteOpen] = React.useState(false)

  const shown = lightbox ? characters[lightbox.character] : undefined
  const images = (shown?.images ?? []).map((img) => ({
    src: mediaUrl(img.assetId),
    alt: t.alt(shown!.name),
    width: img.width ?? undefined,
    height: img.height ?? undefined,
  }))

  async function remove() {
    if (!deleting) return false
    const res = await actions.remove({ id: deleting.id }).catch(() => null)
    if (!res) {
      toast.error(common.networkError)
      return false
    }
    if (!res.ok) {
      toast.error(res.error)
      return false
    }
    toast.success(res.message ?? t.deleted)
    router.refresh()
  }

  return (
    <KhoLayout
      title={tAssets.tabs[kind === "background" ? "backgrounds" : "characters"]}
      hint={t.panelHint}
      shown={characters.length}
      total={allCharacters.length}
      filters={
        <SearchTagFilter
          query={query}
          onQueryChange={setQuery}
          tags={chipTags}
          selected={selectedTags}
          onSelectedChange={setSelectedTags}
          searchPlaceholder={t.searchPlaceholder}
          searchLabel={t.searchLabel}
          wrapTags
        />
      }
      filterFooter={
        <CharacterTagManagerButton
          tags={tags}
          actions={actions}
          isAdmin={viewer.role === "admin"}
          kind={kind}
        />
      }
    >
      {characters.length === 0 && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-4 py-8 text-center">
          <p className="text-sm text-muted-foreground">
            {common.tagFilter.noMatch}
          </p>
          <Button
            type="button"
            variant="outline"
            className="h-10 md:h-9"
            onClick={() => {
              setQuery("")
              setSelectedTags([])
            }}
          >
            {common.tagFilter.resetFilters}
          </Button>
        </div>
      )}
      <ul
        aria-label={t.listLabel}
        className={cn(
          khoGridClass(characters.length),
          characters.length === 0 && "hidden"
        )}
      >
        {characters.map((c, i) => {
          const canEdit = viewer.role === "admin" || c.createdBy === viewer.id
          return (
            <li key={c.id} className={KHO_TILE_CLASS}>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setLightbox({ character: i, index: 0 })}
                  aria-label={t.zoom(c.name)}
                  className="relative block aspect-square w-full cursor-zoom-in overflow-hidden rounded-xl bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <Image
                    src={mediaUrl(c.assetId)}
                    alt={t.alt(c.name)}
                    fill
                    unoptimized
                    loading="lazy"
                    sizes="(min-width: 1536px) 16rem, (min-width: 640px) 14rem, 50vw"
                    className="object-cover"
                  />
                  {c.images.length > 1 && (
                    <span className="glass-strong absolute bottom-1.5 left-1.5 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums">
                      {t.imageCount(c.images.length)}
                    </span>
                  )}
                </button>
                {canEdit && (
                  <div className="absolute top-1.5 right-1.5">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="secondary"
                          size="icon"
                          className="glass-strong size-9 rounded-full shadow-sm pointer-coarse:size-10"
                          aria-label={tAssets.actionsFor(c.name)}
                        >
                          <HugeiconsIcon
                            icon={MoreVerticalIcon}
                            strokeWidth={2}
                            aria-hidden
                          />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-44">
                        <DropdownMenuItem
                          onSelect={() => {
                            setEditing(c)
                            setEditOpen(true)
                          }}
                        >
                          <HugeiconsIcon
                            icon={Edit02Icon}
                            strokeWidth={2}
                            aria-hidden
                          />
                          {t.edit}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() => {
                            setDeleting(c)
                            setDeleteOpen(true)
                          }}
                        >
                          <HugeiconsIcon
                            icon={Delete02Icon}
                            strokeWidth={2}
                            aria-hidden
                          />
                          {t.delete}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )}
              </div>
              <div className="flex min-w-0 flex-col px-1">
                <p className="truncate text-sm font-semibold">{c.name}</p>
                {c.tags.length > 0 && (
                  <p className="truncate text-xs leading-5 text-muted-foreground">
                    {c.tags.join(" · ")}
                  </p>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mt-auto w-full pointer-coarse:h-10"
                asChild
              >
                <Link href={studioHrefFor(kind, c.id)}>{t.useForCompose}</Link>
              </Button>
            </li>
          )
        })}
      </ul>
      {lightbox !== null && images.length > 0 && (
        <ImageLightbox
          images={images}
          index={lightbox.index}
          open
          onClose={() => setLightbox(null)}
          onIndexChange={(index) =>
            setLightbox((cur) => (cur ? { ...cur, index } : cur))
          }
        />
      )}
      {editing && (
        <CharacterDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          character={editing}
          actions={actions}
          maxUploadEdge={maxUploadEdge}
          tagOptions={tagOptions}
          kind={kind}
        />
      )}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t.deleteTitle(deleting?.name ?? "")}
        description={t.deleteDescription}
        confirmLabel={t.delete}
        destructive
        onConfirm={remove}
      />
    </KhoLayout>
  )
}
