"use client"
// Click-to-zoom wrapper: renders its children inside a button that opens the shared lightbox on one image
// (or on a gallery, starting at `index`). Keeps a >= 40px touch target and a visible focus ring.
import { useState, type ReactNode } from "react"
import { cn } from "cn"

import { media as t } from "@/lib/i18n/vi/media"

import { ImageLightbox, type LightboxImage } from "./image-lightbox"

export interface ZoomableImageProps {
  /** the image(s) shown in the lightbox */
  images: LightboxImage[]
  /** which image opens first (default 0) */
  index?: number
  children: ReactNode
  className?: string
  /** accessible name of the button (default "Phóng to ảnh") */
  label?: string
}

export function ZoomableImage({
  images,
  index = 0,
  children,
  className,
  label,
}: ZoomableImageProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        aria-label={label ?? images[index]?.alt ?? t.lightbox.openZoom}
        onClick={() => setOpen(true)}
        className={cn(
          "block min-h-10 min-w-10 cursor-zoom-in rounded-[inherit] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          className
        )}
      >
        {children}
      </button>
      {open && (
        <ImageLightbox
          images={images}
          index={index}
          open={open}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}
