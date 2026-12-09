"use client"

// Logo preset editor (/assets/logos/new, /assets/logos/[id], admin). Upload PNG/SVG (server trims transparent edges and
// stores a PNG with alpha), name, 6x6 cell, opacity, size, padding, default. The live preview uses computeLogoRect on a
// sample photo (1:1 / 4:5 / 9:16) or on the admin's own test image; "Xem ảnh thật" asks the server to composite it with
// the export code and opens the result in the lightbox. Phone order: file -> preview (tap a cell on the image) ->
// cell picker -> sliders; desktop: settings left, sticky preview right.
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

import { SegmentedControl, SwitchTile } from "@/components/app"
import { ImageLightbox } from "@/components/media"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
  LOGO_NAME_MAX,
  LOGO_PADDING_MAX,
  LOGO_SAMPLE_ASPECTS,
  logoPresetSchema,
  NEW_LOGO_PRESET,
  type LogoSampleAspect,
} from "@/lib/schemas/assets"

import {
  CHECKERBOARD,
  LogoGridPicker,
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
      row: preset?.row ?? NEW_LOGO_PRESET.row,
      col: preset?.col ?? NEW_LOGO_PRESET.col,
      opacity: Math.round((preset?.opacity ?? NEW_LOGO_PRESET.opacity) * 100),
      scale: Math.round((preset?.scale ?? NEW_LOGO_PRESET.scale) * 100),
      padding: Math.round((preset?.padding ?? NEW_LOGO_PRESET.padding) * 100),
      isDefault: preset?.isDefault ?? false,
    }),
    [preset]
  )
  const [name, setName] = React.useState(initial.name)
  const [logo, setLogo] = React.useState<LogoFile | null>(initial.logo)
  const [cell, setCell] = React.useState({ row: initial.row, col: initial.col })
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
    row: cell.row,
    col: cell.col,
    opacity: opacity / 100,
    scale: scale / 100,
    padding: padding / 100,
  }
  const dirty =
    name !== initial.name ||
    logo?.assetId !== initial.logo?.assetId ||
    cell.row !== initial.row ||
    cell.col !== initial.col ||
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
      ...placement,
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
      toast.success(res.message)
      router.replace("/assets?tab=logos")
      router.refresh()
    } catch {
      setError(tAssets.uploadErrors.network)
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

  return (
    <form
      id="logo-preset-form"
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-5"
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
        {/* 1. file + name */}
        <Card className="lg:col-start-1 lg:row-start-1">
          <CardHeader>
            <CardTitle>{t.sections.logo}</CardTitle>
            <CardDescription>{t.sections.logoHint}</CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup className="gap-4">
              <Field data-invalid={errors.assetId ? true : undefined}>
                <FieldLabel htmlFor="logo-file">{f.file}</FieldLabel>
                <div
                  className={cn(
                    "flex items-center gap-3 rounded-2xl border border-dashed p-3",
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
                    <Button
                      type="button"
                      variant="outline"
                      className="h-10 w-fit md:h-9"
                      onClick={() => logoInput.current?.click()}
                      disabled={uploadProgress !== null}
                    >
                      {uploadProgress !== null && <Spinner aria-hidden />}
                      {logo ? f.replace : f.pick}
                    </Button>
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
          </CardContent>
        </Card>

        {/* 2. preview (phones: right after the file; desktop: sticky right column) */}
        <Card className="lg:sticky lg:top-[calc(var(--app-topbar-offset,0px)+1rem)] lg:col-start-2 lg:row-span-3 lg:row-start-1">
          <CardHeader>
            <CardTitle>{t.sections.preview}</CardTitle>
            <CardDescription>{t.sections.previewHint}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SegmentedControl
                value={source}
                onValueChange={(v) => setSource(v)}
                options={sourceOptions}
                ariaLabel={p.aspectLabel}
              />
              <label
                htmlFor="logo-show-grid"
                className="flex min-h-10 cursor-pointer items-center gap-2 text-sm"
              >
                <Switch
                  id="logo-show-grid"
                  checked={showGrid}
                  onCheckedChange={setShowGrid}
                />
                {p.showGrid}
              </label>
            </div>
            <div className="mx-auto w-full max-w-md">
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
                onPickCell={setCell}
              />
            </div>
            {!logo && (
              <p className="text-center text-[13px] text-muted-foreground">
                {p.noLogo}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-10 flex-1 md:h-9 md:flex-none"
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
                className="h-10 flex-1 md:h-9 md:flex-none"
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
            <p className="text-[13px] text-muted-foreground">
              {p.realHint} {p.testHint}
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
          </CardContent>
        </Card>

        {/* 3. cell */}
        <Card className="lg:col-start-1 lg:row-start-2">
          <CardHeader>
            <CardTitle>{t.sections.placement}</CardTitle>
            <CardDescription>{t.sections.placementHint}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-3">
            <LogoGridPicker
              row={cell.row}
              col={cell.col}
              onChange={setCell}
              className="max-w-80"
            />
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {f.selectedCell(cell.row + 1, cell.col + 1)}
            </p>
          </CardContent>
        </Card>

        {/* 4. look */}
        <Card className="lg:col-start-1 lg:row-start-3">
          <CardHeader>
            <CardTitle>{t.sections.look}</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup className="gap-3">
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
          </CardContent>
        </Card>
      </div>

      {error && (
        <Alert variant="destructive" role="alert">
          <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="glass-strong sticky bottom-[calc(var(--app-bottom-offset,0px)+0.5rem)] z-30 flex items-center justify-end gap-2 rounded-2xl px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:px-4">
        {dirty && (
          <p
            className="mr-auto hidden text-sm font-medium text-muted-foreground sm:block"
            aria-live="polite"
          >
            {common.saveBar.unsaved}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          className="h-11 flex-1 sm:h-9 sm:flex-none"
          asChild
        >
          <Link href="/assets?tab=logos">{common.cancel}</Link>
        </Button>
        <Button
          type="submit"
          variant="brand"
          className="h-11 flex-[2] sm:h-9 sm:flex-none"
          disabled={pending || uploadProgress !== null || (!!preset && !dirty)}
        >
          {pending && <Spinner aria-hidden />}
          {pending ? t.saving : t.save}
        </Button>
      </div>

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
