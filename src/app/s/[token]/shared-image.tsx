"use client"
// The shared image, fitted to the screen (phones first). Tap -> the shared lightbox (pinch / double-tap zoom, swipe
// down to close). "Tải ảnh" only when the link allows downloads. The image is loaded from /s/<token>/image, which
// re-checks the link on every request (no-store), so a revoked link stops showing at the next load.
import { Download04Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { ZoomableImage } from "@/components/media"
import { Button } from "@/components/ui/button"
import { shareLinks as t } from "@/lib/i18n/vi/share-links"

export function SharedImage({
  src,
  downloadHref,
  width,
  height,
}: {
  src: string
  downloadHref: string | null
  width: number | null
  height: number | null
}) {
  return (
    <>
      <ZoomableImage
        images={[
          {
            src,
            alt: t.public.alt,
            width: width ?? undefined,
            height: height ?? undefined,
            ...(downloadHref ? { downloadUrl: downloadHref } : {}),
          },
        ]}
        label={t.public.zoom}
        className="overflow-hidden rounded-2xl shadow-sm ring-1 ring-foreground/10"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- per-request access-checked route, not optimisable */}
        <img
          src={src}
          alt={t.public.alt}
          width={width ?? undefined}
          height={height ?? undefined}
          decoding="async"
          draggable={false}
          className={
            downloadHref
              ? "block h-auto max-h-[calc(100dvh-6.5rem)] w-auto max-w-full object-contain"
              : "block h-auto max-h-[calc(100dvh-2rem)] w-auto max-w-full object-contain"
          }
        />
      </ZoomableImage>
      {downloadHref && (
        <Button variant="brand" className="h-11 px-6" asChild>
          <a href={downloadHref} download>
            <HugeiconsIcon
              icon={Download04Icon}
              strokeWidth={2}
              data-icon="inline-start"
              aria-hidden
            />
            {t.public.download}
          </a>
        </Button>
      )}
    </>
  )
}
