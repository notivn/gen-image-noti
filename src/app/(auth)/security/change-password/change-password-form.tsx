"use client"

import * as React from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Alert02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRouter } from "next/navigation"
import { Controller, useForm, type Path } from "react-hook-form"
import { toast } from "sonner"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp"
import { Spinner } from "@/components/ui/spinner"
import type { ActionResult } from "@/lib/action-result"
import { auth as tAuth } from "@/lib/i18n/vi/auth"
import { reauth as tReauth } from "@/lib/i18n/vi/reauth"
import {
  changePasswordSchema,
  type ChangePasswordInput,
} from "@/lib/schemas/auth"

import { PasswordInput } from "../../password-input"

const t = tAuth.changePassword

export interface ChangePasswordFormProps {
  action: (input: unknown) => Promise<ActionResult>
  /** forced first-login change: full-width brand button + hint, navigates to `doneHref` afterwards */
  forced?: boolean
  doneHref?: string
  idPrefix?: string
  /** the user has 2FA: the 6-digit code is required too (D1 - a password change proves every factor) */
  withCode?: boolean
}

export function ChangePasswordForm({
  action,
  forced,
  doneHref,
  idPrefix = "pw",
  withCode = false,
}: ChangePasswordFormProps) {
  const router = useRouter()
  const [error, setError] = React.useState<string | null>(null)
  const [code, setCode] = React.useState("")
  const [codeError, setCodeError] = React.useState<string | null>(null)
  const codeRef = React.useRef<HTMLInputElement>(null)
  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  })

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null)
    setCodeError(null)
    if (withCode && !/^\d{6}$/.test(code))
      return setCodeError(tReauth.codeInvalid)
    const res = await action(withCode ? { ...values, code } : values).catch(
      () => null
    )
    if (!res) return setError(tAuth.errors.NETWORK)
    if (!res.ok) {
      setError(res.error)
      for (const [k, msg] of Object.entries(res.fieldErrors ?? {})) {
        if (k === "code") {
          // a wrong / used code: type a fresh one (other failures keep the code the user typed)
          setCode("")
          setCodeError(msg)
        } else form.setError(k as Path<ChangePasswordInput>, { message: msg })
      }
      return
    }
    toast.success(res.message ?? t.changedToast)
    form.reset()
    setCode("")
    if (doneHref) window.location.assign(doneHref)
    else router.refresh() // other sessions were revoked → refresh the sessions list
  })

  const pending = form.formState.isSubmitting
  // a code error moves the focus to the code (once the submit is over: the field is disabled meanwhile)
  React.useEffect(() => {
    if (codeError && !pending) codeRef.current?.focus()
  }, [codeError, pending])
  const fields: {
    name: Path<ChangePasswordInput>
    label: string
    hint?: string
    autoComplete: string
  }[] = [
    {
      name: "currentPassword",
      label: t.current,
      hint: forced ? t.currentForcedHint : undefined,
      autoComplete: "current-password",
    },
    {
      name: "newPassword",
      label: t.next,
      hint: t.nextHint,
      autoComplete: "new-password",
    },
    { name: "confirmPassword", label: t.confirm, autoComplete: "new-password" },
  ]

  return (
    <form
      method="post"
      onSubmit={onSubmit}
      noValidate
      className="flex flex-col gap-5"
    >
      <FieldGroup className="gap-4">
        {fields.map((f, i) => (
          <Controller
            key={f.name}
            control={form.control}
            name={f.name}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid || undefined}>
                <FieldLabel htmlFor={`${idPrefix}-${f.name}`}>
                  {f.label}
                </FieldLabel>
                <PasswordInput
                  {...field}
                  id={`${idPrefix}-${f.name}`}
                  autoComplete={f.autoComplete}
                  autoFocus={forced && i === 0}
                  aria-invalid={fieldState.invalid || undefined}
                />
                {f.hint && !fieldState.error && (
                  <FieldDescription>{f.hint}</FieldDescription>
                )}
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
        ))}
        {withCode && (
          <Field data-invalid={!!codeError || undefined}>
            <FieldLabel htmlFor={`${idPrefix}-code`}>
              {tReauth.codeLabel}
            </FieldLabel>
            <InputOTP
              ref={codeRef}
              id={`${idPrefix}-code`}
              maxLength={6}
              value={code}
              onChange={setCode}
              inputMode="numeric"
              autoComplete="one-time-code"
              disabled={pending}
              aria-invalid={!!codeError || undefined}
            >
              <InputOTPGroup>
                {Array.from({ length: 6 }, (_, i) => (
                  <InputOTPSlot
                    key={i}
                    index={i}
                    className="size-10 text-base"
                  />
                ))}
              </InputOTPGroup>
            </InputOTP>
            {codeError ? (
              <FieldError>{codeError}</FieldError>
            ) : (
              <FieldDescription>{tReauth.codeHelp}</FieldDescription>
            )}
          </Field>
        )}
      </FieldGroup>
      {error && (
        <Alert variant="destructive" role="alert">
          <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className={forced ? "" : "flex justify-end"}>
        <Button
          type="submit"
          variant={forced ? "brand" : "outline"}
          size={forced ? "lg" : "default"}
          disabled={pending}
          className={forced ? "w-full" : undefined}
        >
          {pending && <Spinner aria-hidden />}
          {pending ? t.submitting : t.submit}
        </Button>
      </div>
    </form>
  )
}
