"use client"
// Settings of a share link (create + edit): who may open it (Người có tài khoản / Công khai / Cần mật khẩu), the
// password (mode "password"), the expiry (never, 1 h, 24 h, 7 days or N minutes / hours / days; editing can keep the
// current one) and "Cho tải ảnh về". The server action validates again with the same zod schema
// (src/lib/schemas/share-links.ts) and its field errors are shown under the fields.
import * as React from "react"

import { SecretInput, SegmentedControl } from "@/components/app"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import type { ActionResult } from "@/lib/action-result"
import { common } from "@/lib/i18n/vi/common"
import { shareLinks as t } from "@/lib/i18n/vi/share-links"
import { formatDateTime } from "@/lib/format"
import {
  computeShareExpiry,
  SHARE_EXPIRY_UNITS,
  SHARE_LINK_MODES,
  SHARE_PASSWORD_MIN,
  type ShareExpiry,
  type ShareExpiryUnit,
  type ShareLinkMode,
} from "@/lib/schemas/share-links"

type ExpiryChoice = "never" | "h1" | "h24" | "d7" | "custom" | "keep"

const PRESETS: Record<"h1" | "h24" | "d7", ShareExpiry> = {
  h1: { kind: "in", amount: 1, unit: "hours" },
  h24: { kind: "in", amount: 24, unit: "hours" },
  d7: { kind: "in", amount: 7, unit: "days" },
}

export interface ShareLinkFormPayload {
  mode: ShareLinkMode
  password?: string
  expiry: ShareExpiry | { kind: "keep" }
  allowDownload: boolean
}

export interface ShareLinkFormInitial {
  mode: ShareLinkMode
  allowDownload: boolean
  /** edit: the link already has a password (empty field = keep it) */
  hasPassword?: boolean
  /** edit: current expiry (ISO) shown by "Giữ nguyên" */
  expiresAt?: string | null
}

export function ShareLinkForm({
  variant,
  initial,
  timeZone,
  onSubmit,
  onCancel,
}: {
  variant: "create" | "edit"
  initial: ShareLinkFormInitial
  timeZone: string
  /** runs the action; field errors of a failed result are shown here (the caller toasts / closes on success) */
  onSubmit: (payload: ShareLinkFormPayload) => Promise<ActionResult<unknown>>
  onCancel?: () => void
}) {
  const id = React.useId()
  const [mode, setMode] = React.useState<ShareLinkMode>(initial.mode)
  const [password, setPassword] = React.useState("")
  const [choice, setChoice] = React.useState<ExpiryChoice>(
    variant === "edit" ? "keep" : "h24"
  )
  const [amount, setAmount] = React.useState("3")
  const [unit, setUnit] = React.useState<ShareExpiryUnit>("days")
  const [allowDownload, setAllowDownload] = React.useState(
    initial.allowDownload
  )
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [pending, setPending] = React.useState(false)

  const keepPassword =
    variant === "edit" && initial.mode === "password" && !!initial.hasPassword

  function expiry(): ShareExpiry | { kind: "keep" } {
    if (choice === "keep") return { kind: "keep" }
    if (choice === "never") return { kind: "never" }
    if (choice === "custom") return { kind: "in", amount: Number(amount), unit }
    return PRESETS[choice]
  }

  const preview = (() => {
    const e = expiry()
    if (e.kind === "keep")
      return t.form.keepPreview(
        initial.expiresAt ? formatDateTime(initial.expiresAt, timeZone) : null
      )
    if (e.kind === "never") return t.form.neverPreview
    if (!Number.isInteger(e.amount) || e.amount <= 0) return t.form.expiryBounds
    return t.form.expiresAtPreview(
      formatDateTime(computeShareExpiry(e, new Date()), timeZone)
    )
  })()

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    if (pending) return
    setPending(true)
    setErrors({})
    try {
      const res = await onSubmit({
        mode,
        ...(mode === "password" && password ? { password } : {}),
        expiry: expiry(),
        allowDownload,
      })
      if (!res.ok) setErrors({ _: res.error, ...res.fieldErrors })
    } catch {
      setErrors({ _: common.networkError })
    } finally {
      setPending(false)
    }
  }

  const amountError = errors["expiry.amount"] ?? errors["expiry"]
  const choices: ExpiryChoice[] =
    variant === "edit"
      ? ["keep", "never", "h1", "h24", "d7", "custom"]
      : ["never", "h1", "h24", "d7", "custom"]

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <Field>
        <FieldLabel id={`${id}-mode`}>{t.form.modeLabel}</FieldLabel>
        <SegmentedControl
          value={mode}
          onValueChange={(v) => {
            setMode(v)
            setErrors({})
          }}
          options={SHARE_LINK_MODES.map((m) => ({
            value: m,
            label: t.modesShort[m],
            ariaLabel: t.modes[m],
          }))}
          ariaLabel={t.form.modeLabel}
          fill="always"
        />
        <FieldDescription>{t.modeHints[mode]}</FieldDescription>
      </Field>

      {mode === "password" && (
        <Field data-invalid={errors.password ? true : undefined}>
          <FieldLabel htmlFor={`${id}-password`}>
            {t.form.passwordLabel}
          </FieldLabel>
          <SecretInput
            id={`${id}-password`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={errors.password ? true : undefined}
            inputClassName="text-base sm:text-sm"
          />
          <FieldDescription>
            {keepPassword
              ? t.form.passwordKeepHint
              : t.form.passwordHint(SHARE_PASSWORD_MIN)}
          </FieldDescription>
          {errors.password && <FieldError>{errors.password}</FieldError>}
        </Field>
      )}

      <Field data-invalid={amountError ? true : undefined}>
        <FieldLabel htmlFor={`${id}-expiry`}>{t.form.expiryLabel}</FieldLabel>
        <Select
          value={choice}
          onValueChange={(v) => setChoice(v as ExpiryChoice)}
        >
          <SelectTrigger
            id={`${id}-expiry`}
            className="w-full pointer-coarse:h-10"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {choices.map((c) => (
              <SelectItem key={c} value={c}>
                {t.form.expiryPresets[c]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {choice === "custom" && (
          <div className="grid grid-cols-2 gap-2">
            <Input
              id={`${id}-amount`}
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-label={t.form.amountLabel}
              aria-invalid={amountError ? true : undefined}
              className="h-10 text-base sm:text-sm"
            />
            <Select
              value={unit}
              onValueChange={(v) => setUnit(v as ShareExpiryUnit)}
            >
              <SelectTrigger
                aria-label={t.form.unitLabel}
                className="w-full pointer-coarse:h-10"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SHARE_EXPIRY_UNITS.map((u) => (
                  <SelectItem key={u} value={u}>
                    {t.form.units[u]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <FieldDescription>{preview}</FieldDescription>
        {amountError && <FieldError>{amountError}</FieldError>}
      </Field>

      <label
        htmlFor={`${id}-download`}
        className="flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5"
      >
        <span className="flex min-w-0 flex-col">
          <span className="text-sm font-medium">{t.form.allowDownload}</span>
          <span className="text-xs text-muted-foreground">
            {t.form.allowDownloadHint}
          </span>
        </span>
        <Switch
          id={`${id}-download`}
          checked={allowDownload}
          onCheckedChange={setAllowDownload}
        />
      </label>

      {errors._ && !errors.password && !amountError && (
        <p role="alert" className="text-sm text-destructive-strong">
          {errors._}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            className="h-11 sm:h-9"
            onClick={onCancel}
            disabled={pending}
          >
            {t.form.cancel}
          </Button>
        )}
        <Button type="submit" className="h-11 sm:h-9" disabled={pending}>
          {pending && <Spinner aria-hidden />}
          {variant === "create"
            ? pending
              ? t.form.creating
              : t.form.create
            : pending
              ? t.form.saving
              : t.form.save}
        </Button>
      </div>
    </form>
  )
}
