"use client"

// "Dán cookie" of one Gemini instance: how to copy __Secure-1PSID / __Secure-1PSIDTS (Firefox recommended), the two
// secret fields, the risk box and the admin's password (+ TOTP). Values go straight to the gateway and are wiped from
// state when the dialog closes.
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
import { Spinner } from "@/components/ui/spinner"
import { auth as tAuth } from "@/lib/i18n/vi/auth"
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"
import { common } from "@/lib/i18n/vi/common"
import { reauth as tReauth } from "@/lib/i18n/vi/reauth"

import { ReauthBlock, reauthErrorsOf, RiskBox } from "./sensitive-confirm"
import type { AccountView, AiAccountActions } from "./types"

const CONTENT_CLASS = "max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"

export function GeminiCookieDialog({
  account,
  open,
  onOpenChange,
  action,
  actorTwoFactor,
}: {
  account: AccountView
  open: boolean
  onOpenChange: (open: boolean) => void
  action: AiAccountActions["setGeminiCookie"]
  actorTwoFactor: boolean
}) {
  const router = useRouter()
  const [psid, setPsid] = React.useState("")
  const [psidts, setPsidts] = React.useState("")
  const [risk, setRisk] = React.useState(false)
  const [reauth, setReauth] = React.useState<ReauthValues>(EMPTY_REAUTH)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startPending] = React.useTransition()

  function reset() {
    setPsid("")
    setPsidts("")
    setRisk(false)
    setReauth(EMPTY_REAUTH)
    setErrors({})
    setError(null)
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (pending) return
    setError(null)
    const next: Record<string, string> = {}
    if (psid.trim().length < 20) next.psid = t.validation.psidRequired
    if (!risk) next.riskAccepted = t.validation.riskRequired
    if (!reauthComplete(reauth, actorTwoFactor)) {
      if (!reauth.password) next.password = tReauth.passwordRequired
      else next.code = tReauth.errors.codeRequired
    }
    if (Object.keys(next).length) return setErrors(next)
    setErrors({})
    startPending(async () => {
      const r = await action({
        id: account.id,
        psid,
        psidts,
        riskAccepted: risk,
        reauth: reauthPayload(reauth, actorTwoFactor),
      }).catch(() => null)
      setReauth(EMPTY_REAUTH)
      if (!r) return setError(tAuth.errors.NETWORK)
      if (!r.ok) {
        setError(r.error)
        setErrors(r.fieldErrors ?? {})
        return
      }
      toast.success(r.message ?? t.gemini.cookieSaved)
      reset()
      onOpenChange(false)
      router.refresh()
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return
        if (!o) reset()
        onOpenChange(o)
      }}
    >
      <DialogContent className={CONTENT_CLASS}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-6">
          <DialogHeader>
            <DialogTitle>{t.gemini.cookieTitle}</DialogTitle>
            <DialogDescription>
              {t.gemini.cookieDescription(account.label)}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup className="gap-5">
            <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[13px] leading-5 text-muted-foreground">
              {t.gemini.cookieSteps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <Button asChild variant="outline" className="h-10 w-full sm:w-auto">
              <a
                href="https://gemini.google.com/app"
                target="_blank"
                rel="noopener noreferrer"
              >
                <HugeiconsIcon
                  icon={ArrowUpRight01Icon}
                  strokeWidth={2}
                  aria-hidden
                />
                {t.gemini.openGemini}
              </a>
            </Button>
            <Field data-invalid={!!errors.psid || undefined}>
              <FieldLabel
                htmlFor={`psid-${account.id}`}
                className="font-mono text-[13px]"
              >
                {t.gemini.psid}
              </FieldLabel>
              <SecretInput
                id={`psid-${account.id}`}
                value={psid}
                onChange={(e) => setPsid(e.target.value)}
                aria-invalid={!!errors.psid || undefined}
              />
              {errors.psid && <FieldError>{errors.psid}</FieldError>}
            </Field>
            <Field data-invalid={!!errors.psidts || undefined}>
              <FieldLabel
                htmlFor={`psidts-${account.id}`}
                className="font-mono text-[13px]"
              >
                {t.gemini.psidts}
              </FieldLabel>
              <SecretInput
                id={`psidts-${account.id}`}
                value={psidts}
                onChange={(e) => setPsidts(e.target.value)}
                aria-invalid={!!errors.psidts || undefined}
                aria-describedby={`psidts-${account.id}-hint`}
              />
              <FieldDescription id={`psidts-${account.id}-hint`}>
                {t.gemini.psidtsHint}
              </FieldDescription>
              {errors.psidts && <FieldError>{errors.psidts}</FieldError>}
            </Field>
            <RiskBox
              id={`gemini-risk-${account.id}`}
              accepted={risk}
              onAcceptedChange={setRisk}
              error={errors.riskAccepted}
            />
            <ReauthBlock
              idPrefix={`gemini-reauth-${account.id}`}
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
              onClick={() => onOpenChange(false)}
              disabled={pending}
            >
              {common.cancel}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Spinner aria-hidden />}
              {pending ? t.gemini.savingCookie : t.gemini.saveCookie}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
