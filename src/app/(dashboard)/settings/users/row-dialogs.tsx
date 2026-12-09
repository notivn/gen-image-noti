"use client"

import * as React from "react"
import { Alert02Icon, Copy01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import {
  CopyField,
  EMPTY_REAUTH,
  ReauthFields,
  reauthComplete,
  reauthPayload,
  useCopy,
  type ReauthValues,
} from "@/components/app"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { common } from "@/lib/i18n/vi/common"
import { users as tUsers } from "@/lib/i18n/vi/users"
import { REAUTH_REQUIRED_FIELD } from "@/lib/schemas/reauth"
import {
  changeRoleSchema,
  generateTempPassword,
  resetPasswordSchema,
} from "@/lib/schemas/users"

import { RolePicker } from "./role-picker"
import { TempPasswordField } from "./temp-password-field"
import type { Role, UserActions, UserRow } from "./types"

/** Dialogs can be taller than a phone screen (re-auth block, OTP) → the dialog itself scrolls. */
const CONTENT_CLASS = "max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"

function ErrorAlert({ message }: { message: string }) {
  return (
    <Alert variant="destructive" role="alert">
      <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}

interface RowDialogProps {
  user: UserRow
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}

// ---------------------------------------------------------------------------

/** {password, code} errors from the server: "reauth.password" (users actions) or "password"/"code". */
function reauthErrorsFrom(fieldErrors: Record<string, string> | undefined) {
  if (!fieldErrors) return {}
  return {
    password: fieldErrors["reauth.password"] ?? fieldErrors.password,
    code: fieldErrors["reauth.code"] ?? fieldErrors.code,
  }
}

export function ChangeRoleDialog({
  user,
  open,
  onOpenChange,
  onDone,
  action,
  actorTwoFactor,
}: RowDialogProps & {
  action: UserActions["changeRole"]
  actorTwoFactor: boolean
}) {
  const t = tUsers.changeRole
  const [role, setRole] = React.useState<Role>(
    user.role === "admin" ? "staff" : "admin"
  )
  const [reauth, setReauth] = React.useState<ReauthValues>(EMPTY_REAUTH)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const parsed = changeRoleSchema.safeParse({
      userId: user.id,
      role,
      ...reauthPayload(reauth, actorTwoFactor),
    })
    if (!parsed.success || !reauthComplete(reauth, actorTwoFactor)) {
      setErrors(
        parsed.success
          ? { code: tUsers.changeRole.codeRequired }
          : Object.fromEntries(
              parsed.error.issues.map((i) => [String(i.path[0]), i.message])
            )
      )
      return
    }
    setErrors({})
    setPending(true)
    try {
      const res = await action(parsed.data)
      if (!res.ok) {
        setReauth(EMPTY_REAUTH)
        const re = reauthErrorsFrom(res.fieldErrors)
        setErrors(re as Record<string, string>)
        // shown once: under the password / code field when that is where it belongs
        return setError(
          re.password === res.error || re.code === res.error ? null : res.error
        )
      }
      toast.success(res.message ?? tUsers.toast.roleChanged)
      onOpenChange(false)
      onDone()
    } catch {
      setError(common.networkError)
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className={CONTENT_CLASS}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-6">
          <DialogHeader>
            <DialogTitle>{t.title(user.name || user.email)}</DialogTitle>
            <DialogDescription>{t.description}</DialogDescription>
          </DialogHeader>
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel id="role-label">{t.role}</FieldLabel>
              <RolePicker
                id="role-select"
                value={role}
                onChange={setRole}
                ariaLabel={t.role}
              />
            </Field>
            <ReauthFields
              idPrefix="role"
              twoFactorEnabled={actorTwoFactor}
              value={reauth}
              onChange={setReauth}
              errors={errors}
              passwordLabel={t.password}
              hint={t.passwordHint}
            />
          </FieldGroup>
          {error && <ErrorAlert message={error} />}
          <DialogFooter className="[&>button]:h-10 sm:[&>button]:h-9">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={pending}
            >
              {common.cancel}
            </Button>
            <Button type="submit" disabled={pending || role === user.role}>
              {pending && <Spinner aria-hidden />}
              {pending ? t.submitting : t.submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------

export function ResetPasswordDialog({
  user,
  open,
  onOpenChange,
  onDone,
  action,
  actorTwoFactor,
  needsReauth: initialNeedsReauth,
}: RowDialogProps & {
  action: UserActions["resetPassword"]
  actorTwoFactor: boolean
  /** ask for the acting admin's password (+ TOTP) up front: ADMIN target, or the session is no longer fresh */
  needsReauth: boolean
}) {
  const t = tUsers.resetPassword
  const { copy } = useCopy({ toastMessage: tUsers.toast.credentialsCopied })
  // the server decides (admin target, or staff target without a fresh session) - its marker switches this on
  const [needsReauth, setNeedsReauth] = React.useState(initialNeedsReauth)
  const [reauth, setReauth] = React.useState<ReauthValues>(EMPTY_REAUTH)
  const [reauthErrors, setReauthErrors] = React.useState<{
    password?: string
    code?: string
  }>({})
  const [password, setPassword] = React.useState(() => generateTempPassword())
  const [fieldError, setFieldError] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)
  const [done, setDone] = React.useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const parsed = resetPasswordSchema.safeParse({
      userId: user.id,
      password,
      ...(needsReauth ? { reauth: reauthPayload(reauth, actorTwoFactor) } : {}),
    })
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      if (issue?.path[0] === "reauth")
        return setReauthErrors({ [String(issue.path[1])]: issue.message })
      return setFieldError(issue?.message ?? null)
    }
    if (needsReauth && !reauthComplete(reauth, actorTwoFactor))
      return setReauthErrors({ code: tUsers.changeRole.codeRequired })
    setFieldError(null)
    setReauthErrors({})
    setPending(true)
    try {
      const res = await action(parsed.data)
      if (!res.ok) {
        setReauth(EMPTY_REAUTH)
        const re = reauthErrorsFrom(res.fieldErrors)
        setReauthErrors(re)
        if (res.fieldErrors?.[REAUTH_REQUIRED_FIELD]) setNeedsReauth(true)
        // shown once: under the password / code field when that is where it belongs
        return setError(
          re.password === res.error || re.code === res.error ? null : res.error
        )
      }
      // no toast: the dialog itself switches to its "Đã đặt lại mật khẩu" view
      setDone(true)
      onDone()
    } catch {
      setError(common.networkError)
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className={CONTENT_CLASS}>
        {done ? (
          <>
            <DialogHeader>
              <DialogTitle>{t.doneTitle}</DialogTitle>
              <DialogDescription>{t.doneDescription}</DialogDescription>
            </DialogHeader>
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="reset-done-email">
                  {tUsers.create.doneEmail}
                </FieldLabel>
                <CopyField
                  id="reset-done-email"
                  value={user.email}
                  label={tUsers.create.doneEmail}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="reset-done-password">
                  {tUsers.create.donePassword}
                </FieldLabel>
                <CopyField
                  id="reset-done-password"
                  value={password}
                  label={tUsers.create.donePassword}
                />
              </Field>
            </FieldGroup>
            <DialogFooter className="[&>button]:h-10 sm:[&>button]:h-9">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                {tUsers.create.close}
              </Button>
              <Button
                type="button"
                onClick={() =>
                  void copy(
                    tUsers.create.copyText(
                      user.email,
                      password,
                      `${window.location.origin}/login`
                    )
                  )
                }
              >
                <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden />
                {tUsers.create.copyAll}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} noValidate className="flex flex-col gap-6">
            <DialogHeader>
              <DialogTitle>{t.title(user.name || user.email)}</DialogTitle>
              <DialogDescription>{t.description}</DialogDescription>
            </DialogHeader>
            <Field data-invalid={fieldError ? true : undefined}>
              <FieldLabel htmlFor="reset-password">{t.password}</FieldLabel>
              <TempPasswordField
                id="reset-password"
                value={password}
                onChange={setPassword}
                invalid={!!fieldError}
              />
              <FieldDescription>{tUsers.create.passwordHint}</FieldDescription>
              <FieldError>{fieldError}</FieldError>
            </Field>
            {needsReauth && (
              <div className="flex flex-col gap-4 rounded-2xl border bg-muted/40 p-4">
                <p className="text-sm font-medium">
                  {tUsers.create.adminReauthTitle}
                </p>
                <FieldGroup className="gap-4">
                  <ReauthFields
                    idPrefix="reset-reauth"
                    twoFactorEnabled={actorTwoFactor}
                    value={reauth}
                    onChange={setReauth}
                    errors={reauthErrors}
                    hint={
                      user.role === "admin"
                        ? tUsers.resetPassword.adminReauthHint
                        : tUsers.reauthFreshHint
                    }
                  />
                </FieldGroup>
              </div>
            )}
            {error && <ErrorAlert message={error} />}
            <DialogFooter className="[&>button]:h-10 sm:[&>button]:h-9">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={pending}
              >
                {common.cancel}
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Spinner aria-hidden />}
                {pending ? t.submitting : t.submit}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
