"use client"
// Shared lightbox (yet-another-react-lightbox + Zoom + Download + Counter): every image in the app opens here.
// Touch: swipe between images, pinch / double-tap to zoom, swipe down to close. Labels in Vietnamese.
// Usage: <ImageLightbox images={[{ src, alt }]} index={i} open={open} onClose={() => setOpen(false)} />
// or the click-to-zoom wrapper <ZoomableImage> (./zoomable-image.tsx) for a single image.
import Lightbox from "yet-another-react-lightbox"
import Counter from "yet-another-react-lightbox/plugins/counter"
import Download from "yet-another-react-lightbox/plugins/download"
import Zoom from "yet-another-react-lightbox/plugins/zoom"
import "yet-another-react-lightbox/styles.css"
import "yet-another-react-lightbox/plugins/counter.css"

import { media as t } from "@/lib/i18n/vi/media"

export interface LightboxImage {
  src: string
  alt?: string
  width?: number
  height?: number
  /** when set, the toolbar shows a download button for this image */
  downloadUrl?: string
  downloadFilename?: string
}

export interface ImageLightboxProps {
  images: LightboxImage[]
  index: number
  open: boolean
  onClose: () => void
  /** called when the user swipes to another image */
  onIndexChange?: (index: number) => void
}

const LABELS = {
  Lightbox: t.lightbox.label,
  "Photo gallery": t.lightbox.gallery,
  Slide: t.lightbox.slide,
  "{index} of {total}": t.lightbox.position,
  Previous: t.lightbox.previous,
  Next: t.lightbox.next,
  Close: t.lightbox.close,
  "Zoom in": t.lightbox.zoomIn,
  "Zoom out": t.lightbox.zoomOut,
  Download: t.lightbox.download,
}

export function ImageLightbox({
  images,
  index,
  open,
  onClose,
  onIndexChange,
}: ImageLightboxProps) {
  const anyDownload = images.some((img) => img.downloadUrl)
  return (
    <Lightbox
      open={open}
      close={onClose}
      index={index}
      slides={images.map((img) => ({
        src: img.src,
        alt: img.alt,
        width: img.width,
        height: img.height,
        download: !img.downloadUrl
          ? false
          : img.downloadFilename
            ? { url: img.downloadUrl, filename: img.downloadFilename }
            : img.downloadUrl,
      }))}
      plugins={anyDownload ? [Zoom, Counter, Download] : [Zoom, Counter]}
      labels={LABELS}
      carousel={{ finite: images.length <= 1 }}
      controller={{ closeOnBackdropClick: true, closeOnPullDown: true }}
      zoom={{ maxZoomPixelRatio: 3, scrollToZoom: true }}
      render={
        images.length <= 1
          ? { buttonPrev: () => null, buttonNext: () => null }
          : undefined
      }
      on={{ view: ({ index: i }) => onIndexChange?.(i) }}
      styles={{ container: { backgroundColor: "rgba(0, 0, 0, 0.92)" } }}
    />
  )
}
