"use client"

// Kho -> Logo: the Kho workspace (kho-layout.tsx, no filters) with a grid of flat preset tiles (logo on a transparency
// checkerboard, cell indicator, opacity, default badge; as many columns as fit: khoGridClass). The logo
// opens the shared lightbox. Admins: edit, set / unset default, delete. Staff: read-only (they pick presets in the
// studio and the library).
import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Delete02Icon,
  Edit02Icon,
  MoreVerticalIcon,
  StarIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"
import { toast } from "sonner"

import { ConfirmDialog, ToneBadge } from "@/components/app"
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
import { logoCenter, positionArea } from "@/lib/logo-grid"

import { KHO_TILE_CLASS, KhoLayout, khoGridClass } from "./kho-layout"
import { CHECKERBOARD, LogoPositionIndicator } from "./logo-placement"
import type { LogoPresetActions, LogoPresetItem } from "./types"
import { mediaUrl } from "./upload-file"

const t = tAssets.logos

export function LogoPresetList({
  presets,
  isAdmin,
  actions,
}: {
  presets: LogoPresetItem[]
  isAdmin: boolean
  actions?: LogoPresetActions
}) {
  const router = useRouter()
  const [zoom, setZoom] = React.useState<number | null>(null)
  const [deleting, setDeleting] = React.useState<LogoPresetItem | null>(null)

  async function setDefault(p: LogoPresetItem, next: boolean) {
    if (!actions) return
    const res = await actions
      .setDefault({ id: p.id, isDefault: next })
      .catch(() => null)
    if (!res) return toast.error(common.networkError)
    if (!res.ok) return toast.error(res.error)
    toast.success(next ? t.defaultSet(p.name) : t.defaultUnset)
    router.refresh()
  }

  async function remove() {
    if (!actions || !deleting) return false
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
      title={tAssets.tabs.logos}
      hint={isAdmin ? t.panelHint : t.staffHint}
      total={presets.length}
    >
      <ul aria-label={t.listLabel} className={khoGridClass(presets.length)}>
        {presets.map((p, i) => (
          <li key={p.id} className={KHO_TILE_CLASS}>
            <div className="relative">
              <button
                type="button"
                onClick={() => setZoom(i)}
                aria-label={t.zoom(p.name)}
                className={cn(
                  CHECKERBOARD,
                  "flex aspect-square w-full cursor-zoom-in items-center justify-center overflow-hidden rounded-xl p-4 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- logo at its own aspect ratio */}
                <img
                  src={mediaUrl(p.assetId)}
                  alt=""
                  loading="lazy"
                  className="max-h-full max-w-full object-contain"
                  style={{ opacity: p.opacity }}
                />
              </button>
              {isAdmin && actions && (
                <div className="absolute top-1.5 right-1.5">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="secondary"
                        size="icon"
                        className="glass-strong size-9 rounded-full shadow-sm pointer-coarse:size-10"
                        aria-label={tAssets.actionsFor(p.name)}
                      >
                        <HugeiconsIcon
                          icon={MoreVerticalIcon}
                          strokeWidth={2}
                          aria-hidden
                        />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-48">
                      <DropdownMenuItem asChild>
                        <Link href={`/assets/logos/${p.id}`}>
                          <HugeiconsIcon
                            icon={Edit02Icon}
                            strokeWidth={2}
                            aria-hidden
                          />
                          {t.edit}
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => void setDefault(p, !p.isDefault)}
                      >
                        <HugeiconsIcon
                          icon={StarIcon}
                          strokeWidth={2}
                          aria-hidden
                        />
                        {p.isDefault ? t.unsetDefault : t.setDefault}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => setDeleting(p)}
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
              {p.isDefault && (
                <ToneBadge tone="success" className="absolute top-2 left-2">
                  {tAssets.isDefault}
                </ToneBadge>
              )}
            </div>
            <div className="flex min-w-0 items-start gap-2 px-1">
              <span className="mt-0.5 hidden shrink-0 sm:block">
                <LogoPositionIndicator {...logoCenter(p)} />
              </span>
              <div className="flex min-w-0 flex-col">
                {isAdmin ? (
                  <Link
                    href={`/assets/logos/${p.id}`}
                    className="line-clamp-2 text-sm font-semibold break-words underline-offset-4 hover:underline"
                  >
                    {p.name}
                  </Link>
                ) : (
                  <p className="line-clamp-2 text-sm font-semibold break-words">
                    {p.name}
                  </p>
                )}
                <p className="text-xs leading-5 text-muted-foreground tabular-nums">
                  {t.placementSummary(
                    positionName(p),
                    Math.round(p.opacity * 100)
                  )}
                </p>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {zoom !== null && (
        <ImageLightbox
          images={presets.map((p) => ({
            src: mediaUrl(p.assetId),
            alt: t.alt(p.name),
          }))}
          index={zoom}
          open
          onClose={() => setZoom(null)}
          onIndexChange={setZoom}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t.deleteTitle(deleting?.name ?? "")}
        description={t.deleteDescription}
        confirmLabel={t.delete}
        destructive
        onConfirm={remove}
      />
    </KhoLayout>
  )
}

/** "Dưới phải", "Chính giữa"... of a preset (free center, or its cell for older presets). */
function positionName(p: LogoPresetItem): string {
  const c = logoCenter(p)
  const a = positionArea(c.x, c.y)
  return t.positionName(a.v, a.h)
}
