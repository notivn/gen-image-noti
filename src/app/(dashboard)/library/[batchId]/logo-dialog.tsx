"use client"
// "Chèn logo" after generation (product.md §4.5): pick a logo preset of the Kho, preview it on the real image (the
// overlay uses computeLogoRect on the real image size, the same rect the server composites), apply = new output
// version rendered from the master. Admins may move the logo to another cell / change its opacity for this render.
import * as React from "react"
import Link from "next/link"
import { Stamp01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { ToneBadge } from "@/components/app"
import { mediaSrc } from "@/components/library/batch-poll"
import { logoOverlayBox } from "@/components/library/logo-overlay"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { common } from "@/lib/i18n/vi/common"
import { library as t } from "@/lib/i18n/vi/library"
import { LOGO_GRID_SIZE, type LogoPlacement } from "@/lib/logo-grid"

import type { BatchItemView, LogoPresetOption } from "./types"

type Override = Pick<LogoPlacement, "row" | "col" | "opacity">

function useNaturalSize(
  known: { width: number | null; height: number | null } | null
) {
  const [natural, setNatural] = React.useState<{
    width: number
    height: number
  } | null>(null)
  const size =
    known?.width && known?.height
      ? { width: known.width, height: known.height }
      : natural
  const onLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget
    if (img.naturalWidth && img.naturalHeight)
      setNatural({ width: img.naturalWidth, height: img.naturalHeight })
  }
  return { size, onLoad }
}

/** The real image with the logo drawn where the exported file will have it. */
function LogoPreview({
  item,
  preset,
  placement,
  adjusting,
  onPickCell,
}: {
  item: BatchItemView
  preset: LogoPresetOption | null
  placement: LogoPlacement | null
  adjusting: boolean
  onPickCell: (row: number, col: number) => void
}) {
  // always preview on the plain image (the current one may already carry a logo)
  const plainThumb =
    item.versions.find((v) => v.id === "plain")?.thumbAssetId ??
    item.thumbAssetId
  const image = useNaturalSize({ width: item.width, height: item.height })
  const logo = useNaturalSize(
    preset ? { width: preset.logoWidth, height: preset.logoHeight } : null
  )
  const box =
    preset && placement && image.size && logo.size
      ? logoOverlayBox(image.size, logo.size, placement)
      : null
  return (
    <figure className="flex flex-col gap-2">
      <div
        className="relative w-full overflow-hidden rounded-2xl border bg-muted"
        style={{
          aspectRatio: image.size
            ? `${image.size.width} / ${image.size.height}`
            : "1 / 1",
        }}
      >
        {plainThumb && (
          // eslint-disable-next-line @next/next/no-img-element -- auth-gated media route
          <img
            src={mediaSrc(plainThumb)}
            alt={t.logo.previewLabel}
            onLoad={image.onLoad}
            className="absolute inset-0 size-full object-fill"
          />
        )}
        {preset && (
          // eslint-disable-next-line @next/next/no-img-element -- auth-gated media route
          <img
            src={mediaSrc(preset.logoAssetId)}
            alt=""
            onLoad={logo.onLoad}
            className={cn("absolute object-fill", !box && "invisible size-px")}
            style={
              box ? { ...box, opacity: placement?.opacity ?? 1 } : undefined
            }
          />
        )}
        {adjusting && (
          <div
            className="absolute inset-0 grid"
            style={{
              gridTemplateColumns: `repeat(${LOGO_GRID_SIZE}, 1fr)`,
              gridTemplateRows: `repeat(${LOGO_GRID_SIZE}, 1fr)`,
            }}
          >
            {Array.from({ length: LOGO_GRID_SIZE * LOGO_GRID_SIZE }).map(
              (_, i) => {
                const row = Math.floor(i / LOGO_GRID_SIZE)
                const col = i % LOGO_GRID_SIZE
                const active = placement?.row === row && placement?.col === col
                return (
                  <button
                    key={i}
                    type="button"
                    aria-label={t.logo.pickCell(row, col)}
                    aria-pressed={active}
                    onClick={() => onPickCell(row, col)}
                    className={cn(
                      "border border-white/40 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
                      active ? "bg-brand-red/25" : "hover:bg-white/15"
                    )}
                  />
                )
              }
            )}
          </div>
        )}
      </div>
      <figcaption className="text-xs text-muted-foreground">
        {t.logo.previewLabel}
        {placement && ` · ${t.logo.cellLabel(placement.row, placement.col)}`}
      </figcaption>
    </figure>
  )
}

export function LogoDialog({
  open,
  onOpenChange,
  items,
  presets,
  isAdmin,
  onApply,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: BatchItemView[]
  presets: LogoPresetOption[]
  isAdmin: boolean
  /** resolves true when applied (the dialog then closes) */
  onApply: (presetId: string, override?: Override) => Promise<boolean>
}) {
  const [presetId, setPresetId] = React.useState<string | null>(
    () => (presets.find((p) => p.isDefault) ?? presets[0])?.id ?? null
  )
  const [adjusting, setAdjusting] = React.useState(false)
  const [override, setOverride] = React.useState<Override | null>(null)
  const [pending, setPending] = React.useState(false)
  const preset = presets.find((p) => p.id === presetId) ?? null
  const placement: LogoPlacement | null = preset
    ? { ...preset.placement, ...(adjusting && override ? override : {}) }
    : null
  const first = items[0]

  const pickPreset = (id: string) => {
    setPresetId(id)
    setOverride(null)
  }

  const apply = async () => {
    if (!preset || pending) return
    setPending(true)
    try {
      const done = await onApply(
        preset.id,
        isAdmin && adjusting && override ? override : undefined
      )
      if (done) onOpenChange(false)
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {items.length > 1 ? t.logo.titleMany(items.length) : t.logo.title}
          </DialogTitle>
          <DialogDescription>{t.logo.description}</DialogDescription>
        </DialogHeader>
        {presets.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed p-6 text-center">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-red/10 text-brand-ink">
              <HugeiconsIcon
                icon={Stamp01Icon}
                strokeWidth={1.75}
                className="size-6"
                aria-hidden
              />
            </span>
            <p className="font-semibold">{t.logo.noPresetsTitle}</p>
            <p className="text-sm text-muted-foreground">
              {isAdmin ? t.logo.noPresetsAdmin : t.logo.noPresetsDescription}
            </p>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            {first && (
              <div className="mx-auto w-full max-w-72 sm:max-w-none">
                <LogoPreview
                  item={first}
                  preset={preset}
                  placement={placement}
                  adjusting={isAdmin && adjusting}
                  onPickCell={(row, col) =>
                    setOverride((o) => ({
                      row,
                      col,
                      opacity: o?.opacity ?? preset?.placement.opacity ?? 1,
                    }))
                  }
                />
              </div>
            )}
            <div className="flex min-w-0 flex-col gap-4">
              <div
                role="radiogroup"
                aria-label={t.logo.presetsLabel}
                className="grid grid-cols-2 gap-2"
              >
                {presets.map((p) => {
                  const active = p.id === presetId
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => pickPreset(p.id)}
                      className={cn(
                        "flex min-h-10 flex-col gap-2 rounded-2xl border p-2 text-left transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                        active
                          ? "border-brand-red bg-brand-red/5 ring-1 ring-brand-red/40"
                          : "hover:bg-muted/60"
                      )}
                    >
                      <span className="flex h-14 items-center justify-center rounded-xl bg-white bg-[repeating-conic-gradient(var(--color-neutral-200)_0_25%,transparent_0_50%)] bg-[length:12px_12px] p-2">
                        {/* eslint-disable-next-line @next/next/no-img-element -- auth-gated media route */}
                        <img
                          src={mediaSrc(p.logoAssetId)}
                          alt=""
                          className="max-h-full max-w-full object-contain"
                        />
                      </span>
                      <span className="flex min-w-0 flex-col gap-0.5 px-1">
                        <span className="truncate text-sm font-medium">
                          {p.name}
                        </span>
                        <span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                          {t.logo.cellLabel(p.placement.row, p.placement.col)}
                          {p.isDefault && (
                            <ToneBadge tone="info" className="h-5 text-[11px]">
                              {t.logo.defaultBadge}
                            </ToneBadge>
                          )}
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>
              {isAdmin && preset && (
                <div className="flex flex-col gap-3 rounded-2xl bg-muted/50 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <Label
                      htmlFor="logo-adjust"
                      className="text-sm font-normal"
                    >
                      {t.logo.adjust}
                    </Label>
                    <Switch
                      id="logo-adjust"
                      checked={adjusting}
                      onCheckedChange={(v) => {
                        setAdjusting(v)
                        if (!v) setOverride(null)
                      }}
                    />
                  </div>
                  {adjusting && (
                    <>
                      <p className="text-xs text-muted-foreground">
                        {t.logo.adjustHint}
                      </p>
                      <div className="flex flex-col gap-1.5">
                        <Label
                          htmlFor="logo-opacity"
                          className="flex justify-between text-sm font-normal"
                        >
                          {t.logo.opacity}
                          <span className="text-muted-foreground tabular-nums">
                            {Math.round((placement?.opacity ?? 1) * 100)}%
                          </span>
                        </Label>
                        <input
                          id="logo-opacity"
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={Math.round((placement?.opacity ?? 1) * 100)}
                          onChange={(e) =>
                            setOverride((o) => ({
                              row: o?.row ?? preset.placement.row,
                              col: o?.col ?? preset.placement.col,
                              opacity: Number(e.target.value) / 100,
                            }))
                          }
                          className="h-10 w-full accent-[var(--brand-red)]"
                        />
                      </div>
                      {override && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-10 self-start bg-card md:h-8 pointer-coarse:h-10"
                          onClick={() => setOverride(null)}
                        >
                          {t.logo.reset}
                        </Button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            {common.cancel}
          </Button>
          {presets.length === 0 && isAdmin && (
            <Button asChild>
              <Link href="/assets?tab=logos">
                <HugeiconsIcon
                  icon={Stamp01Icon}
                  strokeWidth={2}
                  data-icon="inline-start"
                  aria-hidden
                />
                {t.logo.openKho}
              </Link>
            </Button>
          )}
          {presets.length > 0 && (
            <Button onClick={() => void apply()} disabled={!preset || pending}>
              {pending && <Spinner aria-hidden />}
              {pending
                ? t.logo.applying
                : items.length > 1
                  ? t.logo.applyMany(items.length)
                  : t.logo.apply}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
