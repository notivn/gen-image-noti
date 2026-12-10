"use client"

// One-photo upload field (dropzone + file picker + camera on phones) with upload progress + "Huỷ tải lên", client-side
// downscale / HEIC -> JPEG and a zoomable preview once uploaded. Style: noti dropzone (noti-design-system.md "Upload
// dropzone"). The hidden <input type="file"> elements are out of the tab order and the accessibility tree: the
// visible buttons open them.
import * as React from "react"
import {
  Camera01Icon,
  CloudUploadIcon,
  Delete02Icon,
  RefreshIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { ZoomableImage } from "@/components/media"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { studio } from "@/lib/i18n/vi/studio"

import {
  prepareImage,
  UPLOAD_ACCEPT,
  uploadFileName,
  uploadImage,
  UploadClientError,
  type UploadedImage,
  type UploadKind,
} from "./upload-client"

const t = studio.upload

export interface ImageUploadFieldProps {
  id: string
  kind: Exclude<UploadKind, "mask">
  value: UploadedImage | null
  onChange: (value: UploadedImage | null) => void
  /** accessible label of the image, e.g. "Ảnh gốc" */
  label: string
  /** longest edge sent to the server (image_processing.maxUploadEdge) */
  maxEdge: number
  onUploadingChange?: (uploading: boolean) => void
  /** extra actions shown under the preview (e.g. "Tô đồ vật") */
  actions?: React.ReactNode
  /** small badge over the preview (e.g. "Đã tô đồ vật") */
  badge?: React.ReactNode
  invalid?: boolean
  describedBy?: string
  className?: string
  /**
   * "canvas" (/studio): the photo sits centred in a fixed-height neutral stage (`stageClassName` sets the height), the
   * actions in a toolbar under it; the empty dropzone and the progress fill the same stage, so nothing jumps.
   */
  variant?: "field" | "canvas"
  stageClassName?: string
}

export function ImageUploadField({
  id,
  kind,
  value,
  onChange,
  label,
  maxEdge,
  onUploadingChange,
  actions,
  badge,
  invalid,
  describedBy,
  className,
  variant = "field",
  stageClassName,
}: ImageUploadFieldProps) {
  const canvas = variant === "canvas"
  const fileRef = React.useRef<HTMLInputElement>(null)
  const cameraRef = React.useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = React.useState(false)
  const [progress, setProgress] = React.useState<number | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const abortRef = React.useRef<AbortController | null>(null)

  React.useEffect(() => () => abortRef.current?.abort(), [])

  async function handleFile(file: File | undefined | null) {
    if (!file) return
    // a new pick replaces an upload still in flight
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setError(null)
    setProgress(0)
    onUploadingChange?.(true)
    try {
      const blob = await prepareImage(file, maxEdge)
      const uploaded = await uploadImage(blob, kind, {
        onProgress: (pct) => {
          if (!ctrl.signal.aborted) setProgress(pct)
        },
        signal: ctrl.signal,
        fileName: uploadFileName(file.name, blob, `${kind}.jpg`),
      })
      // cancelled (or replaced, or the field unmounted) after the server answered: keep the old value
      if (!ctrl.signal.aborted) onChange(uploaded)
    } catch (e) {
      if (!ctrl.signal.aborted)
        setError(e instanceof UploadClientError ? e.message : t.failed)
    } finally {
      onUploadingChange?.(false)
      if (abortRef.current === ctrl) {
        abortRef.current = null
        setProgress(null)
      }
    }
  }

  function cancelUpload() {
    abortRef.current?.abort()
    abortRef.current = null
    setProgress(null)
  }

  // A file picked before hydration (slow phone, server-rendered input) fires no React onChange: pick it up on mount.
  const handleFileRef = React.useRef(handleFile)
  React.useEffect(() => {
    handleFileRef.current = handleFile
  })
  React.useEffect(() => {
    for (const el of [fileRef.current, cameraRef.current]) {
      const file = el?.files?.[0]
      if (el && file) {
        void handleFileRef.current(file)
        el.value = ""
        break
      }
    }
  }, [])

  const inputs = (
    <>
      <input
        ref={fileRef}
        id={id}
        type="file"
        accept={UPLOAD_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          void handleFile(e.target.files?.[0])
          e.target.value = ""
        }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          void handleFile(e.target.files?.[0])
          e.target.value = ""
        }}
      />
    </>
  )

  if (progress !== null) {
    return (
      <div
        className={cn(
          "flex flex-col items-center gap-3 px-4 py-8 text-center",
          canvas
            ? cn("justify-center bg-muted/40", stageClassName)
            : "rounded-2xl border border-dashed border-border bg-muted/30",
          className
        )}
        aria-live="polite"
      >
        <p className="text-sm font-medium tabular-nums">
          {progress === 0 ? t.preparing : t.uploading(progress)}
        </p>
        <Progress value={progress} className="w-full max-w-xs" />
        <Button
          type="button"
          variant="ghost"
          className="pointer-coarse:h-10"
          onClick={cancelUpload}
        >
          {t.cancel}
        </Button>
        {inputs}
      </div>
    )
  }

  if (value && canvas) {
    return (
      <div className={cn("flex flex-col", className)}>
        <div
          className={cn(
            "relative flex items-center justify-center overflow-hidden bg-muted/40",
            stageClassName
          )}
        >
          <ZoomableImage
            images={[
              {
                src: value.url,
                alt: t.previewAlt(label),
                width: value.width,
                height: value.height,
              },
            ]}
            className="absolute inset-0 flex items-center justify-center p-3 lg:p-4"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- authenticated media URL */}
            <img
              src={value.url}
              alt={t.previewAlt(label)}
              width={value.width}
              height={value.height}
              className="h-auto max-h-full w-auto max-w-full rounded-lg shadow-sm ring-1 ring-foreground/5"
            />
          </ZoomableImage>
          {badge && (
            <div className="pointer-events-none absolute top-3 left-3">
              {badge}
            </div>
          )}
          <span className="pointer-events-none absolute right-3 bottom-3 rounded-md bg-background/85 px-1.5 py-0.5 text-[11px] text-muted-foreground tabular-nums shadow-sm">
            {value.width} × {value.height}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t px-3 py-2.5 lg:px-4">
          {actions}
          <div className="ms-auto flex gap-1">
            <Button
              type="button"
              variant="ghost"
              className="pointer-coarse:h-10"
              onClick={() => fileRef.current?.click()}
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                strokeWidth={2}
                data-icon="inline-start"
                aria-hidden
              />
              {t.change}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="text-muted-foreground pointer-coarse:h-10"
              onClick={() => onChange(null)}
            >
              <HugeiconsIcon
                icon={Delete02Icon}
                strokeWidth={2}
                data-icon="inline-start"
                aria-hidden
              />
              {t.remove}
            </Button>
          </div>
        </div>
        {error && (
          <p role="alert" className="px-4 pb-3 text-sm text-destructive">
            {error}
          </p>
        )}
        {inputs}
      </div>
    )
  }

  if (value) {
    return (
      <div
        className={cn(
          "flex flex-col gap-3 sm:flex-row sm:items-start",
          className
        )}
      >
        <div className="relative w-full overflow-hidden rounded-2xl bg-muted ring-1 ring-foreground/10 sm:w-48 sm:shrink-0">
          <ZoomableImage
            images={[
              {
                src: value.url,
                alt: t.previewAlt(label),
                width: value.width,
                height: value.height,
              },
            ]}
            className="block w-full"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- authenticated media URL */}
            <img
              src={value.url}
              alt={t.previewAlt(label)}
              width={value.width}
              height={value.height}
              className="mx-auto max-h-72 w-auto object-contain sm:max-h-56"
            />
          </ZoomableImage>
          {badge && (
            <div className="pointer-events-none absolute top-2 left-2">
              {badge}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {actions}
          <Button
            type="button"
            variant="outline"
            className="pointer-coarse:h-10"
            onClick={() => fileRef.current?.click()}
          >
            <HugeiconsIcon
              icon={RefreshIcon}
              strokeWidth={2}
              data-icon="inline-start"
              aria-hidden
            />
            {t.change}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="pointer-coarse:h-10"
            onClick={() => onChange(null)}
          >
            <HugeiconsIcon
              icon={Delete02Icon}
              strokeWidth={2}
              data-icon="inline-start"
              aria-hidden
            />
            {t.remove}
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {inputs}
      </div>
    )
  }

  return (
    <div className={cn(canvas && "flex flex-col p-3 lg:p-4", className)}>
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          void handleFile(e.dataTransfer.files?.[0])
        }}
        className={cn(
          "flex flex-col items-center gap-3 rounded-2xl border border-dashed px-4 py-6 text-center transition-colors",
          canvas && cn("justify-center", stageClassName),
          dragging
            ? "border-primary bg-primary/5"
            : "border-border bg-muted/30",
          invalid && !dragging && "border-destructive/60"
        )}
      >
        <span
          className={cn(
            "flex items-center justify-center rounded-xl bg-brand-red/10 text-brand-ink",
            canvas ? "size-12" : "size-10"
          )}
        >
          <HugeiconsIcon icon={CloudUploadIcon} strokeWidth={2} aria-hidden />
        </span>
        {canvas && (
          <p className="text-base font-semibold">{t.canvasTitle(label)}</p>
        )}
        <p className="hidden text-sm text-muted-foreground pointer-fine:block">
          {t.drop}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="pointer-coarse:h-10"
            onClick={() => fileRef.current?.click()}
            aria-describedby={describedBy}
          >
            {t.choose}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="hidden pointer-coarse:inline-flex pointer-coarse:h-10"
            onClick={() => cameraRef.current?.click()}
          >
            <HugeiconsIcon
              icon={Camera01Icon}
              strokeWidth={2}
              data-icon="inline-start"
              aria-hidden
            />
            {t.camera}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{t.formats}</p>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {inputs}
    </div>
  )
}
