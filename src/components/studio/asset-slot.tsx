"use client"

// /studio "Thành phần": one compact slot per add-on (Prompt mẫu, Nhân vật, Ảnh nền) instead of a full-width picker each.
// A slot shows the current choice (thumbnail that zooms, name, one meta line), "Bắt buộc" while a required one is empty,
// and an "x" for optional ones; the rest of the slot opens the picker in PickerDialog (bottom sheet on phones, wide
// modal from sm, header / scrolling body / footer with "Xong"). The dialog cannot close while a photo uploads in it
// (closing would cancel the upload).
import * as React from "react"
import {
  ArrowRight01Icon,
  Cancel01Icon,
  StarIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import { cn } from "cn"

import { ZoomableImage } from "@/components/media"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { studio } from "@/lib/i18n/vi/studio"

const t = studio.slots

export function AssetSlot({
  id,
  label,
  value,
  placeholder = t.notChosen,
  meta,
  error,
  thumb,
  icon,
  required,
  starred,
  onOpen,
  onClear,
}: {
  /** `field-<name>`: the form scrolls here on a validation error */
  id: string
  label: string
  /** chosen name, or null = nothing chosen */
  value: string | null
  /** shown when value is null (default "Chưa chọn"; "Không dùng ảnh nền" for an optional slot) */
  placeholder?: string
  /** one short line under the name (labels, angles, "AI tự chọn bối cảnh") */
  meta?: string
  /** validation message: replaces `meta`, red */
  error?: string
  thumb?: { url: string; alt: string } | null
  icon: IconSvgElement
  required?: boolean
  starred?: boolean
  onOpen: () => void
  /** optional slots: "x" clears the choice */
  onClear?: () => void
}) {
  const empty = value === null
  const invalid = !!error
  const errorId = `${id}-error`
  return (
    <div
      id={id}
      className={cn(
        "relative flex min-h-[4.5rem] scroll-mt-24 items-center gap-3 rounded-xl bg-card p-2.5 ring-1 transition-shadow",
        invalid
          ? "ring-destructive/60"
          : "ring-foreground/10 hover:ring-foreground/25",
        !empty && !invalid && "bg-muted/20"
      )}
    >
      {thumb ? (
        <ZoomableImage
          images={[{ src: thumb.url, alt: thumb.alt }]}
          className="relative z-10 size-12 shrink-0 overflow-hidden rounded-lg bg-muted ring-1 ring-foreground/10"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- authenticated media URL */}
          <img
            src={thumb.url}
            alt={thumb.alt}
            loading="lazy"
            className="size-12 object-cover"
          />
        </ZoomableImage>
      ) : (
        <span
          aria-hidden
          className={cn(
            "flex size-12 shrink-0 items-center justify-center rounded-lg",
            empty
              ? "border border-dashed border-border bg-muted/40 text-muted-foreground"
              : "bg-brand-red/10 text-brand-ink"
          )}
        >
          <HugeiconsIcon icon={icon} strokeWidth={2} className="size-5" />
        </span>
      )}
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-label={`${label}: ${value ?? placeholder}. ${t.open(label)}`}
        aria-describedby={invalid ? errorId : undefined}
        className="flex min-w-0 flex-1 flex-col items-start gap-0.5 self-stretch text-left outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
      >
        <span className="flex items-center gap-1.5 text-xs leading-4 text-muted-foreground">
          {label}
          {required && empty && (
            <span
              className={cn(
                "font-medium",
                invalid ? "text-destructive" : "text-brand-ink"
              )}
            >
              · {t.required}
            </span>
          )}
        </span>
        <span
          className={cn(
            "flex max-w-full items-start gap-1 text-sm leading-5 font-semibold",
            empty && "text-muted-foreground"
          )}
        >
          {starred && (
            <HugeiconsIcon
              icon={StarIcon}
              strokeWidth={2}
              aria-hidden
              className="mt-0.5 size-3.5 shrink-0 text-warning [&_path]:fill-current"
            />
          )}
          <span className="line-clamp-2 break-words">
            {value ?? placeholder}
          </span>
        </span>
        {error ? (
          <span
            id={errorId}
            className="line-clamp-2 text-xs leading-4 font-medium text-destructive"
          >
            {error}
          </span>
        ) : (
          meta && (
            <span className="line-clamp-1 text-xs leading-4 text-muted-foreground">
              {meta}
            </span>
          )
        )}
      </button>
      {onClear && !empty ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="relative z-10 size-9 shrink-0 text-muted-foreground pointer-coarse:size-10"
          aria-label={t.clear(label)}
          title={t.clear(label)}
          onClick={onClear}
        >
          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden />
        </Button>
      ) : (
        <HugeiconsIcon
          icon={ArrowRight01Icon}
          strokeWidth={2}
          aria-hidden
          className="mr-1 size-4 shrink-0 text-muted-foreground"
        />
      )}
    </div>
  )
}

export function PickerDialog({
  open,
  onOpenChange,
  title,
  description,
  status,
  busy,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  /** footer, left: what is chosen now */
  status?: React.ReactNode
  /** a photo is uploading inside: keep the dialog open */
  busy?: boolean
  children: React.ReactNode
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => (o || !busy) && onOpenChange(o)}>
      <DialogContent
        className="flex h-[88dvh] flex-col gap-0 overflow-hidden p-0 sm:h-[min(46rem,calc(100dvh-4rem))] sm:max-w-4xl sm:gap-0 sm:p-0"
        onEscapeKeyDown={(e) => busy && e.preventDefault()}
        onInteractOutside={(e) => busy && e.preventDefault()}
      >
        <DialogHeader className="border-b px-5 pt-5 pr-14 pb-4 sm:px-6">
          <DialogTitle className="text-lg font-semibold">{title}</DialogTitle>
          <DialogDescription className="text-[13px]">
            {description}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
          {children}
        </div>
        <DialogFooter className="flex-row items-center gap-3 border-t px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-3">
          <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
            {busy ? t.waitUpload : status}
          </p>
          <Button
            type="button"
            variant="outline"
            className="h-10 min-w-24 shrink-0"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {busy && <Spinner aria-hidden />}
            {t.done}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
