"use client"

// Gemini by cookie: "Thêm tài khoản Gemini" (add mode: optional name + cookies) and "Đổi cookie" of one account
// (update mode). Steps say how to copy the whole Cookie line of gemini.google.com (Firefox recommended) into one
// secret field: since about 2026-11-19 Google refuses __Secure-1PSID + __Secure-1PSIDTS alone, so the 2 fields of
// 0.1.2 are one again. Risk box + the admin's password (+ TOTP).
// The pasted text goes straight to the gateway through the server action. The form body mounts only while the dialog
// is open, so every close (Huỷ, X, Esc, overlay, success) drops what was typed.
import * as React from "react"
import { Alert02Icon, ArrowUpRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import {
  EMPTY_REAUTH,
  reauthComplete,
  reauthPayload,
  SecretInput,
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
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"
import { common } from "@/lib/i18n/vi/common"
import { reauth as tReauth } from "@/lib/i18n/vi/reauth"
import { geminiCookiesSchema, LABEL_MAX } from "@/lib/schemas/ai-accounts"

import {
  formErrorOf,
  ReauthBlock,
  reauthErrorsOf,
  RiskBox,
} from "./sensitive-confirm"
import { GatewayWarning } from "./gateway-warning"
import type { AccountView, AiAccountActions } from "./types"

/** First zod message of the pasted cookies, or null when they parse. */
function cookiesIssue(value: string): string | null {
  const r = geminiCookiesSchema.safeParse(value)
  return r.success ? null : (r.error.issues[0]?.message ?? null)
}

const CONTENT_CLASS = "max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"

type Mode =
  | {
      kind: "add"
      action: AiAccountActions["addGemini"]
      /** gateway off / down: shown at the top, the form stays usable */
      warning?: string | null
    }
  | {
      kind: "update"
      account: AccountView
      action: AiAccountActions["setGeminiCookie"]
    }

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  actorTwoFactor: boolean
}

/** "Thêm tài khoản Gemini" (controlled: opened from the "Thêm kết nối" chooser). */
export function AddGeminiDialog({
  action,
  warning = null,
  ...props
}: Props & {
  action: AiAccountActions["addGemini"]
  warning?: string | null
}) {
  return <CookieDialog {...props} mode={{ kind: "add", action, warning }} />
}

/** "Đổi cookie" of one Gemini account. */
export function GeminiCookieDialog({
  account,
  action,
  ...props
}: Props & {
  account: AccountView
  action: AiAccountActions["setGeminiCookie"]
}) {
  return <CookieDialog {...props} mode={{ kind: "update", account, action }} />
}

function CookieDialog({ open, onOpenChange, ...rest }: Props & { mode: Mode }) {
  const [pending, setPending] = React.useState(false)
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className={CONTENT_CLASS}>
        <CookieForm
          {...rest}
          onClose={() => onOpenChange(false)}
          onPendingChange={setPending}
        />
      </DialogContent>
    </Dialog>
  )
}

function CookieForm({
  mode,
  actorTwoFactor,
  onClose,
  onPendingChange,
}: {
  mode: Mode
  actorTwoFactor: boolean
  onClose: () => void
  onPendingChange: (pending: boolean) => void
}) {
  const router = useRouter()
  const idBase =
    mode.kind === "add" ? "gemini-add" : `gemini-${mode.account.id}`
  const [label, setLabel] = React.useState("")
  const [cookies, setCookies] = React.useState("")
  const [risk, setRisk] = React.useState(false)
  const [reauth, setReauth] = React.useState<ReauthValues>(EMPTY_REAUTH)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startPending] = React.useTransition()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (pending) return
    setError(null)
    const next: Record<string, string> = {}
    const issue = cookiesIssue(cookies)
    if (issue) next.cookies = issue
    if (label.trim().length > LABEL_MAX)
      next.label = t.validation.labelTooLong(LABEL_MAX)
    if (!risk) next.riskAccepted = t.validation.riskRequired
    if (!reauthComplete(reauth, actorTwoFactor)) {
      if (!reauth.password) next.password = tReauth.passwordRequired
      else next.code = tReauth.errors.codeRequired
    }
    if (Object.keys(next).length) return setErrors(next)
    setErrors({})
    onPendingChange(true)
    startPending(async () => {
      const common_ = {
        cookies,
        riskAccepted: risk,
        reauth: reauthPayload(reauth, actorTwoFactor),
      }
      const r = await (
        mode.kind === "add"
          ? mode.action({ ...common_, label })
          : mode.action({ ...common_, id: mode.account.id })
      ).catch(() => null)
      onPendingChange(false)
      setReauth(EMPTY_REAUTH)
      if (!r) return setError(common.networkError)
      if (!r.ok) {
        setError(formErrorOf(r.error, r.fieldErrors))
        setErrors(r.fieldErrors ?? {})
        return
      }
      toast.success(r.message ?? t.gemini.cookieSaved)
      onClose()
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>
          {mode.kind === "add" ? t.gemini.addTitle : t.gemini.updateTitle}
        </DialogTitle>
        <DialogDescription>
          {mode.kind === "add"
            ? t.gemini.addDescription
            : t.gemini.updateDescription(mode.account.label)}
        </DialogDescription>
      </DialogHeader>
      {mode.kind === "add" && mode.warning && (
        <GatewayWarning text={mode.warning} />
      )}
      <FieldGroup className="gap-5">
        <div className="flex flex-col gap-3">
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[13px] leading-5 text-muted-foreground">
            {t.gemini.cookieSteps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <p className="text-xs leading-5 text-muted-foreground">
            {t.gemini.cookieStepsAlt}
          </p>
          <Button asChild variant="outline" className="h-10 w-full sm:w-fit">
            <a
              href="https://gemini.google.com/app"
              target="_blank"
              rel="noopener noreferrer"
            >
              <HugeiconsIcon
                icon={ArrowUpRight01Icon}
                strokeWidth={2}
                data-icon="inline-start"
                aria-hidden
              />
              {t.gemini.openGemini}
            </a>
          </Button>
        </div>
        {mode.kind === "add" && (
          <Field data-invalid={!!errors.label || undefined}>
            <FieldLabel htmlFor={`${idBase}-label`}>
              {t.gemini.label}
            </FieldLabel>
            <Input
              id={`${idBase}-label`}
              value={label}
              maxLength={LABEL_MAX}
              placeholder={t.gemini.labelPlaceholder}
              autoComplete="off"
              className="h-10"
              onChange={(e) => setLabel(e.target.value)}
              aria-invalid={!!errors.label || undefined}
              aria-describedby={`${idBase}-label-hint`}
            />
            <FieldDescription id={`${idBase}-label-hint`}>
              {t.gemini.labelHint}
            </FieldDescription>
            {errors.label && <FieldError>{errors.label}</FieldError>}
          </Field>
        )}
        <Field data-invalid={!!errors.cookies || undefined}>
          <FieldLabel htmlFor={`${idBase}-cookies`}>
            {t.gemini.cookies}
          </FieldLabel>
          <SecretInput
            id={`${idBase}-cookies`}
            value={cookies}
            onChange={(e) => setCookies(e.target.value)}
            aria-invalid={!!errors.cookies || undefined}
            aria-describedby={`${idBase}-cookies-hint`}
          />
          <FieldDescription id={`${idBase}-cookies-hint`}>
            {t.gemini.cookiesHint}
          </FieldDescription>
          {errors.cookies && <FieldError>{errors.cookies}</FieldError>}
        </Field>
        <RiskBox
          id={`${idBase}-risk`}
          accepted={risk}
          onAcceptedChange={setRisk}
          error={errors.riskAccepted}
        />
        <ReauthBlock
          idPrefix={`${idBase}-reauth`}
          twoFactorEnabled={actorTwoFactor}
          value={reauth}
          onChange={setReauth}
          errors={reauthErrorsOf(errors)}
        />
      </FieldGroup>
      {error && (
        <Alert variant="destructive">
          <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <DialogFooter className="[&>button]:h-10 sm:[&>button]:h-9">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={pending}
        >
          {common.cancel}
        </Button>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner aria-hidden />}
          {pending
            ? t.gemini.savingCookie
            : mode.kind === "add"
              ? t.gemini.addSubmit
              : t.gemini.saveCookie}
        </Button>
      </DialogFooter>
    </form>
  )
}
