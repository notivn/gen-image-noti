"use client"
// Version history of one image: the original + every logo version. Picking one makes it the displayed / downloaded
// version (appends an output_versions row server-side; nothing is deleted). Thumbnails keep the image's real aspect
// (object-contain) so a logo near an edge is visible. `open` is separate from `item` so the content does not empty
// out while the dialog animates closed.
import * as React from "react"
import { cn } from "cn"

import { RelativeTime, ToneBadge } from "@/components/app"
import { mediaSrc } from "@/components/library/batch-poll"
import { ZoomableImage } from "@/components/media"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { library as t } from "@/lib/i18n/vi/library"

import type { BatchItemView } from "./types"

export function VersionsDialog({
  item,
  open,
  onOpenChange,
  onSelect,
}: {
  item: BatchItemView | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelect: (itemId: string, version: string) => Promise<boolean>
}) {
  const [pending, setPending] = React.useState<string | null>(null)
  const versions = item?.versions ?? []
  const aspectRatio =
    item?.width && item?.height ? `${item.width} / ${item.height}` : "1 / 1"
  const images = versions.map((v) => ({
    src: mediaSrc(v.outputAssetId),
    alt:
      v.kind === "plain"
        ? t.versions.plain
        : t.versions.logo(v.presetName ?? ""),
  }))
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t.versions.title}</DialogTitle>
          <DialogDescription>{t.versions.description}</DialogDescription>
        </DialogHeader>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {versions.map((v, i) => {
            const current = item?.currentVersion === v.id
            return (
              <li
                key={v.id}
                className={cn(
                  "flex flex-col gap-2 rounded-2xl border p-2",
                  current && "border-brand-red ring-1 ring-brand-red/40"
                )}
              >
                <ZoomableImage
                  images={images}
                  index={i}
                  className="w-full overflow-hidden rounded-xl bg-muted"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- auth-gated media route */}
                  <img
                    src={mediaSrc(v.thumbAssetId ?? v.outputAssetId)}
                    alt={images[i]!.alt}
                    loading="lazy"
                    style={{ aspectRatio }}
                    className="block w-full object-contain"
                  />
                </ZoomableImage>
                <div className="flex min-w-0 flex-col gap-0.5 px-1">
                  <span className="line-clamp-2 text-sm leading-5 font-medium break-words">
                    {v.kind === "plain"
                      ? t.versions.plain
                      : v.presetName
                        ? t.versions.logo(v.presetName)
                        : t.versions.logoUnknown}
                  </span>
                  {v.createdAt && (
                    <RelativeTime
                      value={v.createdAt}
                      className="text-xs text-muted-foreground"
                    />
                  )}
                </div>
                {current ? (
                  <ToneBadge tone="success" className="mx-1 mb-1 self-start">
                    {t.versions.current}
                  </ToneBadge>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="pointer-coarse:h-10"
                    disabled={!!pending}
                    onClick={async () => {
                      if (!item) return
                      setPending(v.id)
                      try {
                        if (await onSelect(item.id, v.id)) onOpenChange(false)
                      } finally {
                        setPending(null)
                      }
                    }}
                  >
                    {pending === v.id && <Spinner aria-hidden />}
                    {t.versions.use}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
