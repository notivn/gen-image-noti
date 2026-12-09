"use client"

// Kho -> Nhân vật: square photo grid (2 columns on phones, up to 6 on wide screens). Every photo opens the shared
// lightbox (the whole set, swipe between characters). "Dùng để ghép" opens the studio in compose mode with the
// character pre-selected; the creator (or an admin) can rename / retag / delete.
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

import { CharacterDialog } from "./character-dialog"
import type { CharacterActions, CharacterItem } from "./types"
import { mediaUrl } from "./upload-file"

const t = tAssets.characters

/** "Thêm nhân vật" (the page's brand action) + its dialog. */
export function AddCharacterButton({
  actions,
  className,
  maxUploadEdge,
}: {
  actions: CharacterActions
  className?: string
  /** image_processing.maxUploadEdge: photos are downscaled to it in the browser */
  maxUploadEdge?: number
}) {
  const [open, setOpen] = React.useState(false)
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
      />
    </>
  )
}

export function CharacterGrid({
  characters,
  viewer,
  actions,
}: {
  characters: CharacterItem[]
  viewer: { id: string; role: "admin" | "staff" }
  actions: CharacterActions
}) {
  const router = useRouter()
  const [lightbox, setLightbox] = React.useState<number | null>(null)
  // the item stays set while its dialog animates out (only `open` flips), so the closing dialog keeps its title and
  // does not flash the "Thêm nhân vật" form or an empty name
  const [editing, setEditing] = React.useState<CharacterItem | null>(null)
  const [editOpen, setEditOpen] = React.useState(false)
  const [deleting, setDeleting] = React.useState<CharacterItem | null>(null)
  const [deleteOpen, setDeleteOpen] = React.useState(false)

  const images = characters.map((c) => ({
    src: mediaUrl(c.assetId),
    alt: t.alt(c.name),
    width: c.width ?? undefined,
    height: c.height ?? undefined,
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
    <>
      <ul
        aria-label={t.listLabel}
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6"
      >
        {characters.map((c, i) => {
          const canEdit = viewer.role === "admin" || c.createdBy === viewer.id
          return (
            <li
              key={c.id}
              className="flex flex-col gap-2 rounded-2xl border bg-card p-2"
            >
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setLightbox(i)}
                  aria-label={t.zoom(c.name)}
                  className="relative block aspect-square w-full cursor-zoom-in overflow-hidden rounded-xl bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <Image
                    src={mediaUrl(c.assetId)}
                    alt={t.alt(c.name)}
                    fill
                    unoptimized
                    loading="lazy"
                    sizes="(min-width: 1536px) 16vw, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                    className="object-cover"
                  />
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
              <div className="flex min-w-0 flex-col gap-1 px-1">
                <p className="truncate text-sm font-medium">{c.name}</p>
                {c.tags.length > 0 && (
                  <p className="line-clamp-1 text-[13px] text-muted-foreground">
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
                <Link
                  href={`/studio?${new URLSearchParams({ mode: "compose", character: c.id }).toString()}`}
                >
                  {t.useForCompose}
                </Link>
              </Button>
            </li>
          )
        })}
      </ul>
      {lightbox !== null && (
        <ImageLightbox
          images={images}
          index={lightbox}
          open
          onClose={() => setLightbox(null)}
          onIndexChange={setLightbox}
        />
      )}
      {editing && (
        <CharacterDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          character={editing}
          actions={actions}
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
    </>
  )
}
