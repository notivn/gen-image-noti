"use client"

// Risk box (must be read + ticked, product.md §4.8) and the admin's password (+ TOTP) block, shared by the dialogs that
// hand a secret to a gateway (add ChatGPT account, Gemini cookie, extension token).
import { Alert02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { ReauthFields, type ReauthValues } from "@/components/app"
import { Checkbox } from "@/components/ui/checkbox"
import { FieldError, FieldGroup } from "@/components/ui/field"
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"

export function RiskBox({
  id,
  accepted,
  onAcceptedChange,
  error,
}: {
  id: string
  accepted: boolean
  onAcceptedChange: (v: boolean) => void
  error?: string
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-warning/30 bg-warning/8 p-4">
      <p className="flex items-center gap-2 text-sm font-medium text-warning-strong">
        <HugeiconsIcon
          icon={Alert02Icon}
          strokeWidth={2}
          className="size-4 shrink-0"
          aria-hidden
        />
        {t.page.risk.title}
      </p>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] leading-5 text-foreground/85">
        {t.page.risk.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <label
        htmlFor={id}
        className="flex min-h-10 cursor-pointer items-center gap-3 rounded-xl text-sm font-medium"
      >
        <Checkbox
          id={id}
          checked={accepted}
          onCheckedChange={(v) => onAcceptedChange(v === true)}
          aria-invalid={!!error || undefined}
        />
        {t.page.risk.accept}
      </label>
      {error && <FieldError>{error}</FieldError>}
    </div>
  )
}

export function ReauthBlock({
  idPrefix,
  twoFactorEnabled,
  value,
  onChange,
  errors,
}: {
  idPrefix: string
  twoFactorEnabled: boolean
  value: ReauthValues
  onChange: (v: ReauthValues) => void
  errors?: { password?: string; code?: string }
}) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border bg-muted/40 p-4">
      <p className="text-sm font-medium">{t.page.reauthTitle}</p>
      <FieldGroup className="gap-4">
        <ReauthFields
          idPrefix={idPrefix}
          twoFactorEnabled={twoFactorEnabled}
          value={value}
          onChange={onChange}
          errors={errors}
          hint={t.page.reauthHint}
        />
      </FieldGroup>
    </div>
  )
}

/** Re-auth field errors from an action result (ReauthError uses password / code, zod uses reauth.password...). */
export function reauthErrorsOf(
  fieldErrors: Record<string, string> | undefined
): {
  password?: string
  code?: string
} {
  return {
    password: fieldErrors?.password ?? fieldErrors?.["reauth.password"],
    code: fieldErrors?.code ?? fieldErrors?.["reauth.code"],
  }
}

/** The form-level error of a failed action, or null when the same text is already shown under a field. */
export function formErrorOf(
  error: string,
  fieldErrors: Record<string, string> | undefined
): string | null {
  return fieldErrors && Object.values(fieldErrors).includes(error)
    ? null
    : error
}
