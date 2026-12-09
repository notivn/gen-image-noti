"use client"
// Shared lightbox (yet-another-react-lightbox + Zoom + Download + Counter): every image in the app opens here.
// Touch: swipe between images, pinch / double-tap to zoom, swipe down to close. Labels in Vietnamese.
// Usage: <ImageLightbox images={[{ src, alt }]} index={i} open={open} onClose={() => setOpen(false)} />
// or the click-to-zoom wrapper <ZoomableImage> (./zoomable-image.tsx) for a single image.
// Optional: `actions` = a bottom action bar (glass pills, safe-area aware) for result images; `returnFocus` = the
// element to focus after closing (e.g. the tile of the image on screen, not the one that opened the viewer).
// Works inside Radix dialogs / sheets: Escape closes only the lightbox, and the dialog's focus trap does not pull
// the focus back out of the viewer (window-level capture guards while open).
import * as React from "react"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import { cn } from "cn"
import Lightbox, {
  stopNavigationEventsPropagation,
  useLightboxState,
  type ControllerRef,
} from "yet-another-react-lightbox"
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

/** One button of the bottom action bar. */
export interface LightboxAction {
  key: string
  label: string
  icon: IconSvgElement
  /** runs with the index of the image on screen */
  onSelect: (index: number) => void
  /** red label (delete) */
  destructive?: boolean
  /**
   * close the viewer first, then run (default true: dialogs and navigation must not open under the viewer);
   * false = run while the viewer stays open (download)
   */
  closes?: boolean
}

export interface ImageLightboxProps {
  images: LightboxImage[]
  index: number
  open: boolean
  onClose: () => void
  /** called when the user swipes to another image */
  onIndexChange?: (index: number) => void
  /** bottom action bar; a function gets the index on screen (actions may differ per image) */
  actions?: LightboxAction[] | ((index: number) => LightboxAction[])
  /** element to focus after closing (default: the element that had the focus when the viewer opened) */
  returnFocus?: (index: number) => HTMLElement | null | undefined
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

/** design-system scrim (noti-design-system.md "Lightbox") */
const SCRIM = "oklch(0.2 0.02 30 / 0.92)"
/** room kept under the image for the action bar */
const BAR_SPACE = "calc(env(safe-area-inset-bottom, 0px) + 5.5rem)"

/** Toolbar / navigation buttons as glass pills, >= 40px, clear of the notch. */
const GLASS_BUTTON = {
  filter: "none",
  margin: 4,
  padding: 8,
  borderRadius: 9999,
  color: "#fff",
  backgroundColor: "oklch(1 0 0 / 0.12)",
  backdropFilter: "blur(12px)",
  WebkitBackdropFilter: "blur(12px)",
} as const

function ActionBar({
  actions,
  onRun,
}: {
  actions: ImageLightboxProps["actions"]
  onRun: (action: LightboxAction, index: number) => void
}) {
  const { currentIndex } = useLightboxState()
  const list =
    typeof actions === "function" ? actions(currentIndex) : (actions ?? [])
  if (list.length === 0) return null
  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] flex justify-center px-3 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]"
      {...stopNavigationEventsPropagation()}
    >
      <div
        role="toolbar"
        aria-label={t.lightbox.actions}
        className="pointer-events-auto grid w-full max-w-md auto-cols-fr grid-flow-col gap-1 rounded-3xl bg-white/10 p-1.5 text-white ring-1 ring-white/15 backdrop-blur-xl sm:flex sm:w-auto sm:max-w-none sm:gap-1.5 sm:rounded-full"
      >
        {list.map((a) => (
          <button
            key={a.key}
            type="button"
            onClick={() => onRun(a, currentIndex)}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl px-2 text-xs font-medium transition-colors outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/80 active:bg-white/20 sm:min-h-10 sm:flex-row sm:gap-1.5 sm:rounded-full sm:px-4 sm:text-sm",
              a.destructive && "text-red-300"
            )}
          >
            <HugeiconsIcon
              icon={a.icon}
              strokeWidth={2}
              className="size-5 sm:size-4"
              aria-hidden
            />
            {a.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function ImageLightbox({
  images,
  index,
  open,
  onClose,
  onIndexChange,
  actions,
  returnFocus,
}: ImageLightboxProps) {
  const id = React.useId()
  const controller = React.useRef<ControllerRef | null>(null)
  const viewed = React.useRef(index)
  React.useEffect(() => {
    viewed.current = index
  }, [index])
  // the element that had the focus when the viewer opened (YARL's own restore cannot see it, see the guard below)
  const [opener] = React.useState<HTMLElement | null>(() =>
    typeof document === "undefined"
      ? null
      : (document.activeElement as HTMLElement | null)
  )
  const pending = React.useRef<{
    action: LightboxAction
    index: number
  } | null>(null)

  // Guards while open (capture phase on window = before Radix's document listeners):
  // - Escape closes the viewer and nothing else (a dialog under it stays open);
  // - focus moving into the viewer is hidden from a dialog's focus trap, which would pull it back.
  React.useEffect(() => {
    if (!open) return
    const root = () =>
      document.querySelector<HTMLElement>(
        `[data-image-lightbox="${CSS.escape(id)}"]`
      )
    const inside = (n: EventTarget | null) =>
      n instanceof Node && !!root()?.contains(n)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !root()) return
      e.stopPropagation()
      e.preventDefault()
      controller.current?.close()
    }
    const onFocusIn = (e: FocusEvent) => {
      if (inside(e.target)) e.stopPropagation()
    }
    const onFocusOut = (e: FocusEvent) => {
      if (inside(e.relatedTarget)) e.stopPropagation()
    }
    window.addEventListener("keydown", onKey, true)
    window.addEventListener("focusin", onFocusIn, true)
    window.addEventListener("focusout", onFocusOut, true)
    return () => {
      window.removeEventListener("keydown", onKey, true)
      window.removeEventListener("focusin", onFocusIn, true)
      window.removeEventListener("focusout", onFocusOut, true)
    }
  }, [open, id])

  const anyDownload = images.some((img) => img.downloadUrl)
  const hasActions = typeof actions === "function" || (actions?.length ?? 0) > 0

  const run = (action: LightboxAction, i: number) => {
    if (action.closes === false) {
      action.onSelect(i)
      return
    }
    pending.current = { action, index: i }
    controller.current?.close()
  }

  return (
    <Lightbox
      open={open}
      close={onClose}
      index={index}
      controller={{
        ref: controller,
        closeOnBackdropClick: true,
        closeOnPullDown: true,
        // handled by the window guard above (so a dialog under the viewer does not close too)
        closeOnEscape: false,
      }}
      portal={{
        container: {
          // a modal Radix dialog sets pointer-events: none on <body>; the viewer must stay clickable
          style: { pointerEvents: "auto" },
          ...({
            "data-image-lightbox": id,
          } as React.HTMLAttributes<HTMLDivElement>),
        },
      }}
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
      // with an action bar, "Tải về" lives there: no second download button at the top
      plugins={
        anyDownload && !hasActions ? [Zoom, Counter, Download] : [Zoom, Counter]
      }
      labels={LABELS}
      carousel={{ finite: images.length <= 1 }}
      zoom={{ maxZoomPixelRatio: 3, scrollToZoom: true }}
      render={{
        ...(images.length <= 1
          ? { buttonPrev: () => null, buttonNext: () => null }
          : {}),
        ...(hasActions
          ? { controls: () => <ActionBar actions={actions} onRun={run} /> }
          : {}),
      }}
      on={{
        view: ({ index: i }) => {
          viewed.current = i
          onIndexChange?.(i)
        },
        exited: () => {
          const next = pending.current
          pending.current = null
          if (next) {
            next.action.onSelect(next.index)
            return
          }
          const target = returnFocus?.(viewed.current) ?? opener
          if (target?.isConnected) target.focus()
        },
      }}
      styles={{
        container: { backgroundColor: SCRIM },
        toolbar: {
          paddingTop: "max(env(safe-area-inset-top, 0px), 8px)",
          paddingRight: "max(env(safe-area-inset-right, 0px), 8px)",
        },
        button: GLASS_BUTTON,
        ...(hasActions ? { slide: { paddingBottom: BAR_SPACE } } : {}),
      }}
    />
  )
}
