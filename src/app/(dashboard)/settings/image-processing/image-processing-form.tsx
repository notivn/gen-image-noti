"use client"

// /settings/image-processing form: JPG quality, master PNG, watermark removal, EXIF phones + date range, upload size,
// retention. Validated with the shared zod schema on both sides; the server action writes app_settings + activity log.
// Same save pattern as the Kho editors: dirty state and a leave warning while unsaved. Layout of Tạo ảnh: panels on
// the left, a sticky "Tóm tắt" inspector on the right (changed rows marked) whose footer holds "Huỷ thay đổi" and the
// brand "Lưu cài đặt" (enabled only when something changed); on phones that footer is a glass bar at the bottom.
import * as React from "react"
import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  InformationCircleIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import {
  FieldGrid,
  Inspector,
  Panel,
  SwitchTile,
  UnitInput,
} from "@/components/app"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import type { ActionResult } from "@/lib/action-result"
import { common } from "@/lib/i18n/vi/common"
import { settings } from "@/lib/i18n/vi/settings"
import {
  imageProcessingFormSchema,
  type ImageProcessingFormInput,
} from "@/lib/schemas/settings"

import {
  PhoneDevicePicker,
  type PhoneDeviceOption,
} from "./phone-device-picker"

const t = settings.imageProcessing

/** raiw-gateway GPU probe (same shape as src/server/gateways/raiw.ts RaiwGpuStatus) */
export type SynthidGpuStatus =
  | { state: "ready"; gpuName: string | null; memoryMb: number | null }
  | { state: "no_gpu" }
  | { state: "unreachable" }

function SynthidGpuNote({
  gpu,
  enabled,
}: {
  gpu: SynthidGpuStatus
  enabled: boolean
}) {
  const g = t.cleanup.synthidGpu
  const ready = gpu.state === "ready"
  const text = ready
    ? g.ready(gpu.gpuName, gpu.memoryMb)
    : enabled
      ? g.keptOn
      : g[gpu.state]
  return (
    <span
      className={cn(
        "mt-1 flex items-start gap-1.5 text-[13px] leading-snug",
        ready ? "text-success-strong" : "text-warning-strong"
      )}
    >
      <HugeiconsIcon
        icon={ready ? CheckmarkCircle02Icon : Alert02Icon}
        strokeWidth={2}
        className="mt-px size-3.5 shrink-0"
        aria-hidden
      />
      {text}
    </span>
  )
}

type NumberKey =
  "jpgQuality" | "exifDaysBack" | "maxUploadEdge" | "retentionDays"

function toText(v: number | null) {
  return v === null ? "" : String(v)
}

function toNumber(text: string): number {
  const trimmed = text.trim()
  return trimmed === "" ? Number.NaN : Number(trimmed)
}

export function ImageProcessingForm({
  initial,
  action,
  deviceOptions,
  synthidGpu,
}: {
  initial: ImageProcessingFormInput
  action: (input: unknown) => Promise<ActionResult>
  deviceOptions: readonly PhoneDeviceOption[]
  synthidGpu: SynthidGpuStatus
}) {
  const router = useRouter()
  // the last saved values: the baseline of "dirty" (moves forward after each successful save)
  const [saved, setSaved] = React.useState(initial)
  const [keepMaster, setKeepMaster] = React.useState(initial.keepMaster)
  const [watermarkRemoval, setWatermarkRemoval] = React.useState(
    initial.watermarkRemoval
  )
  const [synthidRemoval, setSynthidRemoval] = React.useState(
    initial.synthidRemoval
  )
  const [phoneDevices, setPhoneDevices] = React.useState<string[] | null>(
    initial.phoneDevices
  )
  const [text, setText] = React.useState<Record<NumberKey, string>>({
    jpgQuality: toText(initial.jpgQuality),
    exifDaysBack: toText(initial.exifDaysBack),
    maxUploadEdge: toText(initial.maxUploadEdge),
    retentionDays: toText(initial.retentionDays),
  })
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()

  const dirty =
    keepMaster !== saved.keepMaster ||
    watermarkRemoval !== saved.watermarkRemoval ||
    synthidRemoval !== saved.synthidRemoval ||
    JSON.stringify(phoneDevices) !== JSON.stringify(saved.phoneDevices) ||
    text.jpgQuality !== toText(saved.jpgQuality) ||
    text.exifDaysBack !== toText(saved.exifDaysBack) ||
    text.maxUploadEdge !== toText(saved.maxUploadEdge) ||
    text.retentionDays !== toText(saved.retentionDays)

  React.useEffect(() => {
    if (!dirty || pending) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [dirty, pending])

  function discard() {
    setKeepMaster(saved.keepMaster)
    setWatermarkRemoval(saved.watermarkRemoval)
    setSynthidRemoval(saved.synthidRemoval)
    setPhoneDevices(saved.phoneDevices)
    setText({
      jpgQuality: toText(saved.jpgQuality),
      exifDaysBack: toText(saved.exifDaysBack),
      maxUploadEdge: toText(saved.maxUploadEdge),
      retentionDays: toText(saved.retentionDays),
    })
    setErrors({})
    setError(null)
  }

  const numberField = (key: NumberKey) => ({
    id: `ip-${key}`,
    value: text[key],
    inputMode: "numeric" as const,
    className: "h-10",
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": `ip-${key}-help`,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setText((prev) => ({ ...prev, [key]: e.target.value })),
  })

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const candidate = {
      jpgQuality: toNumber(text.jpgQuality),
      keepMaster,
      watermarkRemoval,
      synthidRemoval,
      exifDaysBack: toNumber(text.exifDaysBack),
      maxUploadEdge: toNumber(text.maxUploadEdge),
      retentionDays:
        text.retentionDays.trim() === "" ? null : toNumber(text.retentionDays),
      phoneDevices,
    }
    const parsed = imageProcessingFormSchema.safeParse(candidate)
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((i) => [String(i.path[0]), i.message])
        )
      )
      setError(t.invalid)
      return
    }
    setErrors({})
    startTransition(async () => {
      const res = await action(parsed.data).catch(() => null)
      if (!res) return setError(common.networkError)
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {})
        return setError(res.error)
      }
      setSaved(parsed.data)
      toast.success(res.message ?? t.saved)
      router.refresh()
    })
  }

  const fieldFor = (
    key: NumberKey,
    label: string,
    hint: string,
    unit?: string,
    placeholder?: string
  ) => (
    <Field data-invalid={errors[key] ? true : undefined}>
      <FieldLabel htmlFor={`ip-${key}`}>{label}</FieldLabel>
      <UnitInput {...numberField(key)} unit={unit} placeholder={placeholder} />
      <FieldDescription id={`ip-${key}-help`}>{hint}</FieldDescription>
      <FieldError>{errors[key]}</FieldError>
    </Field>
  )

  const total = deviceOptions.length
  const summaryRows: {
    key: string
    label: string
    value: string
    changed: boolean
  }[] = [
    {
      key: "jpg",
      label: t.summary.jpg,
      value: text.jpgQuality || "-",
      changed: text.jpgQuality !== toText(saved.jpgQuality),
    },
    {
      key: "master",
      label: t.summary.master,
      value: keepMaster ? t.summary.keep : t.summary.drop,
      changed: keepMaster !== saved.keepMaster,
    },
    {
      key: "watermark",
      label: t.summary.watermark,
      value: watermarkRemoval ? t.summary.remove : t.summary.off,
      changed: watermarkRemoval !== saved.watermarkRemoval,
    },
    {
      key: "synthid",
      label: t.summary.synthid,
      value: synthidRemoval ? t.summary.remove : t.summary.off,
      changed: synthidRemoval !== saved.synthidRemoval,
    },
    {
      key: "devices",
      label: t.summary.devices,
      value:
        phoneDevices === null
          ? t.summary.allDevices(total)
          : t.summary.someDevices(phoneDevices.length, total),
      changed:
        JSON.stringify(phoneDevices) !== JSON.stringify(saved.phoneDevices),
    },
    {
      key: "days",
      label: t.summary.days,
      value: text.exifDaysBack ? t.summary.daysBack(text.exifDaysBack) : "-",
      changed: text.exifDaysBack !== toText(saved.exifDaysBack),
    },
    {
      key: "maxEdge",
      label: t.summary.maxEdge,
      value: text.maxUploadEdge ? t.summary.px(text.maxUploadEdge) : "-",
      changed: text.maxUploadEdge !== toText(saved.maxUploadEdge),
    },
    {
      key: "retention",
      label: t.summary.retention,
      value: text.retentionDays.trim()
        ? t.summary.after(text.retentionDays.trim())
        : t.summary.forever,
      changed: text.retentionDays !== toText(saved.retentionDays),
    },
  ]
  const changedCount = summaryRows.filter((r) => r.changed).length

  return (
    // Tạo ảnh layout: settings panels in 1 (lg) or 2 (xl) columns, a sticky summary inspector on the right whose
    // footer bar holds Huỷ thay đổi + the brand Lưu cài đặt (a glass bar stuck to the bottom on phones)
    <form
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_22rem]"
    >
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1 lg:gap-5">
        <Panel title={t.output.title} hint={t.output.description}>
          <FieldGrid cols={2}>
            {fieldFor(
              "jpgQuality",
              t.output.jpgQuality,
              t.output.jpgQualityHint
            )}
          </FieldGrid>
          <SwitchTile
            id="ip-keepMaster"
            label={t.output.keepMaster}
            description={t.output.keepMasterHint}
            checked={keepMaster}
            onCheckedChange={setKeepMaster}
          />
        </Panel>
        <Panel title={t.cleanup.title} hint={t.cleanup.description}>
          <SwitchTile
            id="ip-watermarkRemoval"
            label={t.cleanup.watermarkRemoval}
            description={t.cleanup.watermarkRemovalHint}
            checked={watermarkRemoval}
            onCheckedChange={setWatermarkRemoval}
          />
          <SwitchTile
            id="ip-synthidRemoval"
            label={t.cleanup.synthidRemoval}
            description={t.cleanup.synthidRemovalHint}
            checked={synthidRemoval}
            onCheckedChange={(v) => {
              setSynthidRemoval(v)
              if (errors.synthidRemoval)
                setErrors(({ synthidRemoval: _, ...rest }) => rest)
            }}
            // without a GPU it can only be turned off, never on
            disabled={synthidGpu.state !== "ready" && !synthidRemoval}
            extra={
              <>
                <SynthidGpuNote gpu={synthidGpu} enabled={synthidRemoval} />
                {errors.synthidRemoval && (
                  <span
                    role="alert"
                    className="mt-1 text-[13px] leading-snug text-destructive"
                  >
                    {errors.synthidRemoval}
                  </span>
                )}
              </>
            }
          />
          <FieldGrid cols={2}>
            {fieldFor(
              "exifDaysBack",
              t.cleanup.exifDaysBack,
              t.cleanup.exifDaysBackHint,
              t.cleanup.days
            )}
          </FieldGrid>
        </Panel>
      </div>
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-2 lg:gap-5 xl:col-start-2 xl:row-start-1">
        <Panel title={t.devices.title} hint={t.devices.description}>
          <PhoneDevicePicker
            options={deviceOptions}
            value={phoneDevices}
            onChange={(next) => {
              setPhoneDevices(next)
              if (errors.phoneDevices)
                setErrors(({ phoneDevices: _, ...rest }) => rest)
            }}
            error={errors.phoneDevices}
          />
        </Panel>
        <Panel title={t.limits.title} hint={t.limits.description}>
          <FieldGrid cols={2}>
            {fieldFor(
              "maxUploadEdge",
              t.limits.maxUploadEdge,
              t.limits.maxUploadEdgeHint,
              t.limits.px
            )}
            {fieldFor(
              "retentionDays",
              t.limits.retention,
              t.limits.retentionHint,
              t.cleanup.days,
              t.limits.retentionPlaceholder
            )}
          </FieldGrid>
        </Panel>
      </div>
      <Inspector
        label={t.summary.label}
        title={t.summary.title}
        hint={t.summary.hint}
        className="lg:col-start-2 lg:row-span-2 lg:row-start-1 xl:col-start-3"
        bodyClassName="gap-3"
        bar={
          <>
            <p
              className="min-w-0 flex-1 truncate text-sm font-medium text-muted-foreground max-sm:sr-only lg:basis-full"
              aria-live="polite"
            >
              {dirty ? t.summary.changedCount(changedCount) : t.noChanges}
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-11 flex-1 sm:flex-none lg:flex-1"
              onClick={discard}
              disabled={!dirty || pending}
            >
              {t.discard}
            </Button>
            <Button
              type="submit"
              variant="brand"
              className="h-11 flex-[2] px-5 sm:flex-none lg:flex-[2]"
              disabled={!dirty || pending}
            >
              {pending && <Spinner aria-hidden />}
              {pending ? t.saving : t.save}
            </Button>
          </>
        }
      >
        <dl className="flex flex-col divide-y text-sm">
          {summaryRows.map((r) => (
            <div
              key={r.key}
              className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0"
            >
              <dt className="text-muted-foreground">{r.label}</dt>
              <dd className="flex min-w-0 items-center gap-1.5 text-right font-medium tabular-nums">
                {r.changed && (
                  <span
                    className="size-1.5 shrink-0 rounded-full bg-warning"
                    title={t.summary.changed}
                  >
                    <span className="sr-only">{t.summary.changed}: </span>
                  </span>
                )}
                <span className="truncate">{r.value}</span>
              </dd>
            </div>
          ))}
        </dl>
        {error && (
          <Alert variant="destructive" role="alert">
            <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <p className="flex items-start gap-1.5 border-t pt-3 text-xs leading-5 text-muted-foreground">
          <HugeiconsIcon
            icon={InformationCircleIcon}
            strokeWidth={2}
            aria-hidden
            className="mt-0.5 size-3.5 shrink-0"
          />
          {t.honesty}
        </p>
      </Inspector>
    </form>
  )
}
