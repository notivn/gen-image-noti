"use client"

// /settings/image-processing form: JPG quality, master PNG, watermark removal, EXIF phones + date range, upload size,
// retention. Validated with the shared zod schema on both sides; the server action writes app_settings + activity log.
import * as React from "react"
import { Alert02Icon, InformationCircleIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { FieldGrid, SwitchTile, UnitInput } from "@/components/app"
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
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import type { ActionResult } from "@/lib/action-result"
import { auth as tAuth } from "@/lib/i18n/vi/auth"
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
}: {
  initial: ImageProcessingFormInput
  action: (input: unknown) => Promise<ActionResult>
  deviceOptions: readonly PhoneDeviceOption[]
}) {
  const router = useRouter()
  const [keepMaster, setKeepMaster] = React.useState(initial.keepMaster)
  const [watermarkRemoval, setWatermarkRemoval] = React.useState(
    initial.watermarkRemoval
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
      if (!res) return setError(tAuth.errors.NETWORK)
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {})
        return setError(res.error)
      }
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

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Alert>
        <HugeiconsIcon
          icon={InformationCircleIcon}
          strokeWidth={2}
          aria-hidden
        />
        <AlertDescription>{t.honesty}</AlertDescription>
      </Alert>
      <Card>
        <CardHeader>
          <CardTitle>{t.output.title}</CardTitle>
          <CardDescription>{t.output.description}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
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
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t.cleanup.title}</CardTitle>
          <CardDescription>{t.cleanup.description}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <SwitchTile
            id="ip-watermarkRemoval"
            label={t.cleanup.watermarkRemoval}
            description={t.cleanup.watermarkRemovalHint}
            checked={watermarkRemoval}
            onCheckedChange={setWatermarkRemoval}
          />
          <FieldGrid cols={2}>
            {fieldFor(
              "exifDaysBack",
              t.cleanup.exifDaysBack,
              t.cleanup.exifDaysBackHint,
              t.cleanup.days
            )}
          </FieldGrid>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t.devices.title}</CardTitle>
          <CardDescription>{t.devices.description}</CardDescription>
        </CardHeader>
        <CardContent>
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
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t.limits.title}</CardTitle>
          <CardDescription>{t.limits.description}</CardDescription>
        </CardHeader>
        <CardContent>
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
        </CardContent>
      </Card>
      {error && (
        <Alert variant="destructive" role="alert">
          <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="flex justify-end">
        <Button
          type="submit"
          variant="brand"
          className="h-10 w-full sm:w-auto"
          disabled={pending}
        >
          {pending && <Spinner aria-hidden />}
          {pending ? t.saving : t.save}
        </Button>
      </div>
    </form>
  )
}
