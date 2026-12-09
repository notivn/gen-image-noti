"use client"

// "Đồng bộ cookie tự động" (extension Noti Gemini Sync): after the admin's password (+ TOTP) the token and the public
// endpoint of the instance are shown with copy buttons; "Đổi token" rotates it. Offered only when the Gemini gateway has
// a public HTTPS address (open-questions.md #12). The body mounts only while the dialog is open, so the revealed token,
// endpoint and typed password are dropped on every close.
import * as React from "react"
import { Alert02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import {
  CopyField,
  EMPTY_REAUTH,
  reauthComplete,
  reauthPayload,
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
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"
import { common } from "@/lib/i18n/vi/common"

import { formErrorOf, ReauthBlock, reauthErrorsOf } from "./sensitive-confirm"
import type { AccountView, AiAccountActions, ExtensionView } from "./types"

type Props = {
  account: AccountView
  open: boolean
  onOpenChange: (open: boolean) => void
  action: AiAccountActions["geminiExtension"]
  actorTwoFactor: boolean
}

export function GeminiExtensionDialog({ open, onOpenChange, ...rest }: Props) {
  const [pending, setPending] = React.useState(false)
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <ExtensionForm
          {...rest}
          onClose={() => onOpenChange(false)}
          onPendingChange={setPending}
        />
      </DialogContent>
    </Dialog>
  )
}

function ExtensionForm({
  account,
  action,
  actorTwoFactor,
  onClose,
  onPendingChange,
}: Omit<Props, "open" | "onOpenChange"> & {
  onClose: () => void
  onPendingChange: (pending: boolean) => void
}) {
  const [info, setInfo] = React.useState<ExtensionView | null>(null)
  const [reauth, setReauth] = React.useState<ReauthValues>(EMPTY_REAUTH)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startPending] = React.useTransition()

  function run(rotate: boolean) {
    if (pending || !reauthComplete(reauth, actorTwoFactor)) return
    setError(null)
    onPendingChange(true)
    startPending(async () => {
      const r = await action({
        id: account.id,
        rotate,
        reauth: reauthPayload(reauth, actorTwoFactor),
      }).catch(() => null)
      onPendingChange(false)
      setReauth(EMPTY_REAUTH)
      if (!r) return setError(common.networkError)
      if (!r.ok) {
        setError(formErrorOf(r.error, r.fieldErrors))
        setErrors(r.fieldErrors ?? {})
        return
      }
      setErrors({})
      setInfo(r.data)
      if (r.message) toast.success(r.message)
    })
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        run(false)
      }}
      noValidate
      className="flex flex-col gap-6"
    >
      <DialogHeader>
        <DialogTitle>{t.gemini.extensionTitle}</DialogTitle>
        <DialogDescription>{t.gemini.extensionDescription}</DialogDescription>
      </DialogHeader>
      <FieldGroup className="gap-5">
        {info && (
          <>
            <Field>
              <FieldLabel htmlFor={`ext-endpoint-${account.id}`}>
                {t.gemini.extensionEndpoint}
              </FieldLabel>
              <CopyField
                id={`ext-endpoint-${account.id}`}
                value={info.endpoint}
                label={t.gemini.extensionEndpoint}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`ext-token-${account.id}`}>
                {t.gemini.extensionToken}
              </FieldLabel>
              <CopyField
                id={`ext-token-${account.id}`}
                value={info.token}
                label={t.gemini.extensionToken}
              />
              <FieldDescription>{t.gemini.extensionHint}</FieldDescription>
            </Field>
          </>
        )}
        <ReauthBlock
          idPrefix={`ext-reauth-${account.id}`}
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
          {common.close}
        </Button>
        {info ? (
          <Button
            type="button"
            variant="destructive"
            disabled={pending || !reauthComplete(reauth, actorTwoFactor)}
            onClick={() => run(true)}
          >
            {pending && <Spinner aria-hidden />}
            {t.gemini.extensionRotate}
          </Button>
        ) : (
          <Button
            type="submit"
            disabled={pending || !reauthComplete(reauth, actorTwoFactor)}
          >
            {pending && <Spinner aria-hidden />}
            {t.gemini.extensionReveal}
          </Button>
        )}
      </DialogFooter>
    </form>
  )
}
