"use client"

// Logo preset editor (/assets/logos/new, /assets/logos/[id], admin). Upload PNG/SVG (server trims transparent edges and
// stores a PNG with alpha), name, free position (logo center anywhere on the image), opacity, size, padding, default.
// The live preview uses computeLogoRect on a sample photo (1:1 / 4:5 / 9:16) or on the admin's own test image; "Xem ảnh
// thật" asks the server to composite it with the export code and opens the result in the lightbox. The logo is moved
// on the preview itself (drag, tap the image, arrow keys; snaps to cell centers, grid lines and the image middle) and
// in the inspector (quick align left / middle / right and top / middle / bottom, two sliders). Layout of Tạo ảnh: the preview
// canvas first (phones: with a "Chọn file logo" button while there is no logo), a sticky settings inspector on the right
// whose footer bar holds the save actions.
import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Alert02Icon,
  CloudUploadIcon,
  ImageUploadIcon,
  ViewIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"
import { toast } from "sonner"

import {
  Inspector,
  PanelHeader,
  SegmentedControl,
  SwitchTile,
} from "@/components/app"
import { ImageLightbox } from "@/components/media"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { assets as tAssets } from "@/lib/i18n/vi/assets"
import { common } from "@/lib/i18n/vi/common"
import {
  alignedCenter,
  cellCenter,
  computeLogoRect,
  LOGO_GRID_SIZE,
  nearestCell,
  roundUnit,
  type AxisAlign,
} from "@/lib/logo-grid"
import {
  LOGO_NAME_MAX,
  LOGO_PADDING_MAX,
  LOGO_SAMPLE_ASPECTS,
  logoPresetSchema,
  NEW_LOGO_PRESET,
  type LogoSampleAspect,
} from "@/lib/schemas/assets"

import {
  CHECKERBOARD,
  LogoLivePreview,
  type PreviewBase,
} from "./logo-placement"
import type { LogoPresetActions, LogoPresetItem } from "./types"
import {
  downscaleImage,
  mediaUrl,
  uploadKhoFile,
  UploadFailure,
} from "./upload-file"

const t = tAssets.logos
const f = t.fields
const p = t.preview

export type LogoSamples = Record<
  LogoSampleAspect,
  { src: string; width: number; height: number }
>

interface LogoFile {
  assetId: string
  width: number
  height: number
}

type PreviewSource = LogoSampleAspect | "test"

function Slider({
  id,
  label,
  value,
  min,
  max,
  onChange,
  error,
}: {
  id: string
  label: string
  /** 0..100 */
  value: number
  min: number
  max: number
  onChange: (v: number) => void
  error?: string
}) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <div className="flex items-center justify-between gap-3">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <span className="min-w-12 rounded-lg bg-muted px-2 py-0.5 text-right text-sm font-medium tabular-nums">
          {f.percent(value)}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-valuetext={f.percent(value)}
        className="h-10 w-full cursor-pointer accent-brand-red"
      />
      <FieldError>{error}</FieldError>
    </Field>
  )
}

export function LogoPresetEditor({
  preset,
  samples,
  actions,
}: {
  /** null = new preset */
  preset: LogoPresetItem | null
  samples: LogoSamples
  actions: LogoPresetActions
}) {
  const router = useRouter()
  const initial = React.useMemo(
    () => ({
      name: preset?.name ?? "",
      logo: preset
        ? {
            assetId: preset.assetId,
            width: preset.logoWidth,
            height: preset.logoHeight,
          }
        : null,
      // presets saved before free placement have no x / y: they sit in the middle of their cell
      pos:
        preset && preset.x !== null && preset.y !== null
          ? { x: preset.x, y: preset.y }
          : preset
            ? cellCenter(preset.row, preset.col)
            : { x: NEW_LOGO_PRESET.x, y: NEW_LOGO_PRESET.y },
      opacity: Math.round((preset?.opacity ?? NEW_LOGO_PRESET.opacity) * 100),
      scale: Math.round((preset?.scale ?? NEW_LOGO_PRESET.scale) * 100),
      padding: Math.round((preset?.padding ?? NEW_LOGO_PRESET.padding) * 100),
      isDefault: preset?.isDefault ?? false,
    }),
    [preset]
  )
  const [name, setName] = React.useState(initial.name)
  const [logo, setLogo] = React.useState<LogoFile | null>(initial.logo)
  const [pos, setPos] = React.useState(initial.pos)
  const [snap, setSnap] = React.useState(true)
  const [opacity, setOpacity] = React.useState(initial.opacity)
  const [scale, setScale] = React.useState(initial.scale)
  const [padding, setPadding] = React.useState(initial.padding)
  const [isDefault, setIsDefault] = React.useState(initial.isDefault)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)
  const [uploadProgress, setUploadProgress] = React.useState<number | null>(
    null
  )

  const [source, setSource] = React.useState<PreviewSource>("4:5")
  const [test, setTest] = React.useState<{
    blob: Blob
    url: string
    width: number
    height: number
  } | null>(null)
  const [showGrid, setShowGrid] = React.useState(true)
  const [real, setReal] = React.useState<{
    src: string
    width: number
    height: number
  } | null>(null)
  const [rendering, setRendering] = React.useState(false)

  const logoInput = React.useRef<HTMLInputElement>(null)
  const testInput = React.useRef<HTMLInputElement>(null)

  React.useEffect(
    () => () => {
      if (test) URL.revokeObjectURL(test.url)
    },
    [test]
  )

  const placement = {
    ...nearestCell(pos.x, pos.y),
    x: pos.x,
    y: pos.y,
    opacity: opacity / 100,
    scale: scale / 100,
    padding: padding / 100,
  }
  const dirty =
    name !== initial.name ||
    logo?.assetId !== initial.logo?.assetId ||
    roundUnit(pos.x) !== roundUnit(initial.pos.x) ||
    roundUnit(pos.y) !== roundUnit(initial.pos.y) ||
    opacity !== initial.opacity ||
    scale !== initial.scale ||
    padding !== initial.padding ||
    isDefault !== initial.isDefault

  React.useEffect(() => {
    if (!dirty || pending) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [dirty, pending])

  async function pickLogo(file: File | undefined) {
    if (!file) return
    setError(null)
    setUploadProgress(0)
    try {
      const up = await uploadKhoFile(file, "logo", setUploadProgress)
      setLogo(up)
      if (errors.assetId) setErrors(({ assetId: _, ...rest }) => rest)
      if (!name.trim())
        setName(
          file.name
            .replace(/\.[^.]+$/, "")
            .replace(/[_-]+/g, " ")
            .slice(0, LOGO_NAME_MAX)
        )
    } catch (e) {
      setError(
        e instanceof UploadFailure ? e.message : tAssets.uploadErrors.generic
      )
    } finally {
      setUploadProgress(null)
    }
  }

  async function pickTest(file: File | undefined) {
    if (!file) return
    try {
      const small = await downscaleImage(file, 1600)
      setTest({ ...small, url: URL.createObjectURL(small.blob) })
      setSource("test")
    } catch {
      toast.error(tAssets.uploadErrors.invalid_image)
    }
  }

  const base: PreviewBase =
    source === "test" && test
      ? {
          src: test.url,
          width: test.width,
          height: test.height,
          alt: p.testImage,
        }
      : {
          ...samples[source === "test" ? "4:5" : source],
          alt: p.sampleAlt,
        }

  // the logo's size on the shown image: quick align puts its edge `padding` of a cell away from the image edge
  const logoRect = logo
    ? computeLogoRect(base.width, base.height, {
        ...placement,
        logoW: logo.width,
        logoH: logo.height,
      })
    : null
  const margin =
    (placement.padding * Math.min(base.width, base.height)) / LOGO_GRID_SIZE
  const align = (axis: "x" | "y", where: AxisAlign) => {
    const v = logoRect
      ? axis === "x"
        ? alignedCenter(where, base.width, logoRect.width, margin)
        : alignedCenter(where, base.height, logoRect.height, margin)
      : where === "start"
        ? 0.5 / LOGO_GRID_SIZE
        : where === "end"
          ? 1 - 0.5 / LOGO_GRID_SIZE
          : 0.5
    setPos((p) => ({ ...p, [axis]: roundUnit(v) }))
  }
  const alignedTo = (axis: "x" | "y", where: AxisAlign) => {
    if (!logoRect) return false
    const center =
      axis === "x"
        ? (logoRect.left + logoRect.width / 2) / base.width
        : (logoRect.top + logoRect.height / 2) / base.height
    const target =
      axis === "x"
        ? alignedCenter(where, base.width, logoRect.width, margin)
        : alignedCenter(where, base.height, logoRect.height, margin)
    return Math.abs(center - target) < 0.004
  }

  async function renderReal() {
    if (!logo) return toast.error(t.logoRequired)
    setRendering(true)
    try {
      const form = new FormData()
      form.set(
        "input",
        JSON.stringify({
          assetId: logo.assetId,
          ...placement,
          aspect: source === "test" ? "4:5" : source,
        })
      )
      if (source === "test" && test) form.set("test", test.blob, "test.jpg")
      const res = await actions.preview(form)
      if (!res.ok) return toast.error(res.error)
      setReal({
        src: res.data.dataUrl,
        width: res.data.width,
        height: res.data.height,
      })
    } catch {
      toast.error(p.failed)
    } finally {
      setRendering(false)
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const candidate = {
      name,
      assetId: logo?.assetId ?? "",
      x: roundUnit(pos.x),
      y: roundUnit(pos.y),
      opacity: placement.opacity,
      scale: placement.scale,
      padding: placement.padding,
      isDefault,
    }
    const parsed = logoPresetSchema.safeParse(candidate)
    if (!parsed.success) {
      const next: Record<string, string> = {}
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message
      if (next.assetId) next.assetId = t.logoRequired
      setErrors(next)
      setError(t.invalid)
      return
    }
    setErrors({})
    setPending(true)
    try {
      const res = preset
        ? await actions.update({ ...parsed.data, id: preset.id })
        : await actions.create(parsed.data)
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {})
        return setError(res.error)
      }
      toast.success(res.message ?? t.saved)
      router.replace("/assets?tab=logos")
      router.refresh()
    } catch {
      setError(common.networkError)
    } finally {
      setPending(false)
    }
  }

  const sourceOptions = [
    ...LOGO_SAMPLE_ASPECTS.map((a) => ({
      value: a as PreviewSource,
      label: a,
    })),
    ...(test ? [{ value: "test" as PreviewSource, label: p.testImage }] : []),
  ]

  const pickLogoButton = (className?: string) => (
    <Button
      type="button"
      variant="outline"
      className={cn("h-10 md:h-9", className)}
      onClick={() => logoInput.current?.click()}
      disabled={uploadProgress !== null}
    >
      {uploadProgress !== null && <Spinner aria-hidden />}
      {logo ? f.replace : f.pick}
    </Button>
  )

  return (
    // Tạo ảnh layout: (1) the preview canvas - a stage that keeps the sample photo whole at any size, the 6x6 cell
    // picker on it, its tools in a toolbar under it; (2) a sticky inspector with the file, the look sliders and the
    // save bar (Huỷ + brand "Lưu mẫu logo"); phones: canvas, settings, then the bar stuck to the bottom.
    <form
      id="logo-preset-form"
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]"
    >
      <Card className="min-w-0 gap-0 overflow-hidden p-0 lg:col-start-1 lg:row-start-1">
        <PanelHeader
          titleId="logo-preview-title"
          title={t.sections.preview}
          hint={t.sections.previewHint}
          aside={
            <label
              htmlFor="logo-show-grid"
              className="flex min-h-10 cursor-pointer items-center gap-2 text-sm whitespace-nowrap"
            >
              <Switch
                id="logo-show-grid"
                checked={showGrid}
                onCheckedChange={setShowGrid}
              />
              {p.showGrid}
            </label>
          }
        />
        <div
          role="group"
          aria-labelledby="logo-preview-title"
          className="relative h-[min(115vw,30rem)] bg-muted/40 sm:h-[32rem] lg:h-[min(calc(100dvh-var(--app-topbar-offset,0px)-17rem),48rem)] lg:min-h-[26rem]"
        >
          {/* size container: the preview is as large as fits, at the photo's own aspect ratio */}
          <div className="[container-type:size] absolute inset-3 flex items-center justify-center lg:inset-4">
            <div
              style={{
                width: `min(100cqw, calc(100cqh * ${base.width} / ${base.height}))`,
              }}
            >
              <LogoLivePreview
                base={base}
                logo={
                  logo
                    ? {
                        src: mediaUrl(logo.assetId),
                        width: logo.width,
                        height: logo.height,
                        alt: t.alt(name),
                      }
                    : null
                }
                placement={placement}
                showGrid={showGrid}
                onMove={setPos}
                snap={snap}
                className="rounded-lg shadow-sm"
              />
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t px-4 py-3 lg:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              value={source}
              onValueChange={(v) => setSource(v)}
              options={sourceOptions}
              ariaLabel={p.aspectLabel}
            />
            <div className="flex flex-1 flex-wrap justify-end gap-2">
              {!logo && pickLogoButton("flex-1 sm:flex-none lg:hidden")}
              <Button
                type="button"
                variant="ghost"
                className="h-10 flex-1 sm:flex-none md:h-9"
                onClick={() => testInput.current?.click()}
              >
                <HugeiconsIcon
                  icon={ImageUploadIcon}
                  strokeWidth={2}
                  data-icon="inline-start"
                  aria-hidden
                />
                {test ? p.changeTest : p.pickTest}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-10 flex-1 sm:flex-none md:h-9"
                onClick={() => void renderReal()}
                disabled={!logo || rendering}
              >
                {rendering ? (
                  <Spinner aria-hidden />
                ) : (
                  <HugeiconsIcon
                    icon={ViewIcon}
                    strokeWidth={2}
                    data-icon="inline-start"
                    aria-hidden
                  />
                )}
                {rendering ? p.rendering : p.real}
              </Button>
            </div>
          </div>
          <p className="text-[13px] text-muted-foreground" aria-live="polite">
            <span className="font-medium text-foreground">
              {f.positionText(Math.round(pos.x * 100), Math.round(pos.y * 100))}
            </span>
            {!logo && ` · ${p.noLogo}`}
            {` · ${p.realHint} ${p.testHint}`}
          </p>
          <input
            ref={testInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            tabIndex={-1}
            aria-label={p.pickTest}
            onChange={(e) => {
              void pickTest(e.target.files?.[0])
              e.target.value = ""
            }}
          />
        </div>
      </Card>

      <Inspector
        label={t.sections.settings}
        className="lg:col-start-2 lg:row-start-1"
        bodyClassName="gap-0 p-0 lg:p-0"
        bar={
          <>
            <p
              className="min-w-0 flex-1 truncate text-sm font-medium text-muted-foreground max-sm:sr-only lg:basis-full"
              aria-live="polite"
            >
              {dirty ? common.saveBar.unsaved : tAssets.noChanges}
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-11 flex-1 sm:flex-none lg:flex-1"
              asChild
            >
              <Link href="/assets?tab=logos">{common.cancel}</Link>
            </Button>
            <Button
              type="submit"
              variant="brand"
              className="h-11 flex-[2] px-5 sm:flex-none lg:flex-[2]"
              disabled={
                pending || uploadProgress !== null || (!!preset && !dirty)
              }
            >
              {pending && <Spinner aria-hidden />}
              {pending ? t.saving : t.save}
            </Button>
          </>
        }
      >
        {error && (
          <div className="border-b p-4 lg:p-5">
            <Alert variant="destructive" role="alert">
              <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          </div>
        )}
        {/* 1. file + name */}
        <section aria-labelledby="logo-file-title">
          <PanelHeader
            titleId="logo-file-title"
            title={t.sections.logo}
            hint={t.sections.logoHint}
          />
          <FieldGroup className="gap-4 p-4 lg:p-5">
            <Field data-invalid={errors.assetId ? true : undefined}>
              <FieldLabel htmlFor="logo-file">{f.file}</FieldLabel>
              <div
                className={cn(
                  "flex items-center gap-3 rounded-xl border border-dashed p-3",
                  logo ? "border-border" : "border-border bg-muted/30",
                  errors.assetId && "border-destructive"
                )}
              >
                {logo ? (
                  <LogoThumb
                    assetId={logo.assetId}
                    alt={t.alt(name || f.file)}
                  />
                ) : (
                  <span className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-brand-red/10 text-brand-ink">
                    <HugeiconsIcon
                      icon={CloudUploadIcon}
                      strokeWidth={2}
                      aria-hidden
                    />
                  </span>
                )}
                <div className="flex min-w-0 flex-col gap-2">
                  {pickLogoButton("w-fit")}
                  <p className="text-[13px] text-muted-foreground">
                    {f.pickHint}
                  </p>
                </div>
              </div>
              {uploadProgress !== null && (
                <Progress
                  value={uploadProgress}
                  aria-label={tAssets.uploading}
                />
              )}
              <input
                ref={logoInput}
                id="logo-file"
                type="file"
                accept="image/png,image/svg+xml,image/webp,.svg"
                className="sr-only"
                tabIndex={-1}
                onChange={(e) => {
                  void pickLogo(e.target.files?.[0])
                  e.target.value = ""
                }}
              />
              <FieldError>{errors.assetId}</FieldError>
            </Field>
            <Field data-invalid={errors.name ? true : undefined}>
              <FieldLabel htmlFor="logo-name">{f.name}</FieldLabel>
              <Input
                id="logo-name"
                value={name}
                maxLength={LOGO_NAME_MAX}
                placeholder={f.namePlaceholder}
                aria-invalid={errors.name ? true : undefined}
                autoComplete="off"
                onChange={(e) => {
                  setName(e.target.value)
                  if (errors.name) setErrors(({ name: _, ...rest }) => rest)
                }}
              />
              <FieldError>{errors.name}</FieldError>
            </Field>
          </FieldGroup>
        </section>

        {/* 2. position */}
        <section aria-labelledby="logo-position-title">
          <PanelHeader
            titleId="logo-position-title"
            title={t.sections.position}
            hint={t.sections.positionHint}
            className="border-t"
          />
          <FieldGroup className="gap-3 p-4 lg:p-5">
            <AlignRow
              label={f.alignH}
              options={[
                ["start", f.alignLeft],
                ["center", f.alignCenterH],
                ["end", f.alignRight],
              ]}
              isActive={(w) => alignedTo("x", w)}
              onPick={(w) => align("x", w)}
            />
            <AlignRow
              label={f.alignV}
              options={[
                ["start", f.alignTop],
                ["center", f.alignMiddle],
                ["end", f.alignBottom],
              ]}
              isActive={(w) => alignedTo("y", w)}
              onPick={(w) => align("y", w)}
            />
            <Slider
              id="logo-pos-x"
              label={f.positionX}
              value={Math.round(pos.x * 100)}
              min={0}
              max={100}
              onChange={(v) => setPos((p) => ({ ...p, x: v / 100 }))}
              error={errors.x}
            />
            <Slider
              id="logo-pos-y"
              label={f.positionY}
              value={Math.round(pos.y * 100)}
              min={0}
              max={100}
              onChange={(v) => setPos((p) => ({ ...p, y: v / 100 }))}
              error={errors.y}
            />
            <SwitchTile
              id="logo-snap"
              label={f.snap}
              description={f.snapHint}
              checked={snap}
              onCheckedChange={setSnap}
            />
          </FieldGroup>
        </section>

        {/* 3. look */}
        <section aria-labelledby="logo-look-title">
          <PanelHeader
            titleId="logo-look-title"
            title={t.sections.look}
            className="border-t"
          />
          <FieldGroup className="gap-3 p-4 lg:p-5">
            <Slider
              id="logo-opacity"
              label={f.opacity}
              value={opacity}
              min={5}
              max={100}
              onChange={setOpacity}
              error={errors.opacity}
            />
            <Slider
              id="logo-scale"
              label={f.scale}
              value={scale}
              min={10}
              max={100}
              onChange={setScale}
              error={errors.scale}
            />
            <Slider
              id="logo-padding"
              label={f.padding}
              value={padding}
              min={0}
              max={Math.round(LOGO_PADDING_MAX * 100)}
              onChange={setPadding}
              error={errors.padding}
            />
            <SwitchTile
              id="logo-default"
              label={f.isDefault}
              description={f.isDefaultHint}
              checked={isDefault}
              onCheckedChange={setIsDefault}
            />
          </FieldGroup>
        </section>
      </Inspector>

      {real && (
        <ImageLightbox
          images={[
            {
              src: real.src,
              width: real.width,
              height: real.height,
              alt: p.realAlt,
            },
          ]}
          index={0}
          open
          onClose={() => setReal(null)}
        />
      )}
    </form>
  )
}

function AlignRow({
  label,
  options,
  isActive,
  onPick,
}: {
  label: string
  options: [AxisAlign, string][]
  isActive: (where: AxisAlign) => boolean
  onPick: (where: AxisAlign) => void
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm font-medium">{label}</span>
      <div role="group" aria-label={label} className="flex gap-1">
        {options.map(([where, text]) => {
          const on = isActive(where)
          return (
            <Button
              key={where}
              type="button"
              variant={on ? "secondary" : "outline"}
              aria-pressed={on}
              aria-label={f.alignLabel(label, text)}
              className={cn(
                "h-10 min-w-14 px-3 md:h-9",
                on && "ring-1 ring-brand-red/50"
              )}
              onClick={() => onPick(where)}
            >
              {text}
            </Button>
          )
        })}
      </div>
    </div>
  )
}

function LogoThumb({ assetId, alt }: { assetId: string; alt: string }) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={alt}
        className={cn(
          CHECKERBOARD,
          "flex size-16 shrink-0 cursor-zoom-in items-center justify-center overflow-hidden rounded-xl border p-1.5 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- small logo thumbnail, natural aspect */}
        <img
          src={mediaUrl(assetId)}
          alt=""
          className="max-h-full max-w-full object-contain"
        />
      </button>
      {open && (
        <ImageLightbox
          images={[{ src: mediaUrl(assetId), alt }]}
          index={0}
          open
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}
