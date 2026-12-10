"use client"

// "Thêm tài khoản ChatGPT": OpenAI login through the gateway's OAuth (recommended, auto-renew) or a pasted access token
// (no renewal). Both end with the risk box + the admin's password (+ TOTP). The token / callback typed here goes to the
// server action and straight to the gateway. The form mounts only while the dialog is open (every close drops what was
// typed) and asks the gateway for the OpenAI login link as soon as it opens, so the steps match the buttons.
import * as React from "react"
import {
  Alert02Icon,
  ArrowUpRight01Icon,
  Login03Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import {
  EMPTY_REAUTH,
  reauthComplete,
  reauthPayload,
  SecretInput,
  SegmentedControl,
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
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { aiAccounts as t, formatVnShort } from "@/lib/i18n/vi/ai-accounts"
import { common } from "@/lib/i18n/vi/common"
import { reauth as tReauth } from "@/lib/i18n/vi/reauth"

import {
  formErrorOf,
  ReauthBlock,
  reauthErrorsOf,
  RiskBox,
} from "./sensitive-confirm"
import { GatewayWarning } from "./gateway-warning"
import type { AiAccountActions, OAuthStartView } from "./types"

const CONTENT_CLASS = "max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
type Method = "oauth" | "token"

function Steps({ items }: { items: readonly string[] }) {
  return (
    <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[13px] leading-5 text-muted-foreground">
      {items.map((s) => (
        <li key={s}>{s}</li>
      ))}
    </ol>
  )
}

type Actions = Pick<AiAccountActions, "startOAuth" | "finishOAuth" | "addToken">

export function AddChatgptDialog({
  trigger,
  open: openProp,
  onOpenChange,
  actions,
  actorTwoFactor,
  fake = false,
  warning = null,
}: {
  /** uncontrolled use: the button that opens the dialog */
  trigger?: React.ReactNode
  /** controlled use (opened from the "Thêm kết nối" chooser) */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  actions: Actions
  actorTwoFactor: boolean
  /** GATEWAY_FAKE=1: the login link is not real, so offer a fake callback instead of opening OpenAI */
  fake?: boolean
  /** gateway off / down: shown at the top, the form stays usable */
  warning?: string | null
}) {
  const [openState, setOpenState] = React.useState(false)
  const open = openProp ?? openState
  const setOpen = onOpenChange ?? setOpenState
  const [pending, setPending] = React.useState(false)
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className={CONTENT_CLASS}>
        <AddChatgptForm
          actions={actions}
          actorTwoFactor={actorTwoFactor}
          fake={fake}
          warning={warning}
          onClose={() => setOpen(false)}
          onPendingChange={setPending}
        />
      </DialogContent>
    </Dialog>
  )
}

function AddChatgptForm({
  actions,
  actorTwoFactor,
  onClose,
  onPendingChange,
  fake,
  warning,
}: {
  actions: Actions
  actorTwoFactor: boolean
  fake: boolean
  warning: string | null
  onClose: () => void
  onPendingChange: (pending: boolean) => void
}) {
  const router = useRouter()
  const [method, setMethod] = React.useState<Method>("oauth")
  const [oauth, setOauth] = React.useState<OAuthStartView | null>(null)
  const [callback, setCallback] = React.useState("")
  const [token, setToken] = React.useState("")
  const [risk, setRisk] = React.useState(false)
  const [reauth, setReauth] = React.useState<ReauthValues>(EMPTY_REAUTH)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState<string | null>(null)
  const [starting, startStarting] = React.useTransition()
  const [pending, startPending] = React.useTransition()

  function startLink() {
    setError(null)
    startStarting(async () => {
      const r = await actions.startOAuth().catch(() => null)
      if (!r) return setError(common.networkError)
      if (!r.ok) return setError(r.error)
      setOauth(r.data)
      setCallback("")
    })
  }

  // ask for the login link once, as soon as the dialog opens (the steps start with "Bấm Mở trang đăng nhập OpenAI")
  const autoStarted = React.useRef(false)
  const startOnOpen = React.useEffectEvent(() => startLink())
  React.useEffect(() => {
    if (autoStarted.current) return
    autoStarted.current = true
    startOnOpen()
  }, [])

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (pending) return
    setError(null)
    const next: Record<string, string> = {}
    if (method === "oauth" && !oauth)
      next.callback = t.validation.sessionInvalid
    if (method === "oauth" && !callback.trim())
      next.callback = t.validation.callbackRequired
    if (method === "token" && !token.trim())
      next.accessToken = t.validation.tokenRequired
    if (!risk) next.riskAccepted = t.validation.riskRequired
    if (!reauthComplete(reauth, actorTwoFactor)) {
      if (!reauth.password) next.password = tReauth.passwordRequired
      else next.code = tReauth.errors.codeRequired
    }
    if (Object.keys(next).length) return setErrors(next)
    setErrors({})
    onPendingChange(true)
    startPending(async () => {
      const payload = {
        riskAccepted: risk,
        reauth: reauthPayload(reauth, actorTwoFactor),
      }
      const r =
        method === "oauth"
          ? await actions
              .finishOAuth({
                ...payload,
                sessionId: oauth!.sessionId,
                callback,
              })
              .catch(() => null)
          : await actions
              .addToken({ ...payload, accessToken: token })
              .catch(() => null)
      onPendingChange(false)
      setReauth(EMPTY_REAUTH)
      if (!r) return setError(common.networkError)
      if (!r.ok) {
        setError(formErrorOf(r.error, r.fieldErrors))
        setErrors(r.fieldErrors ?? {})
        return
      }
      toast.success(r.message ?? t.add.added)
      onClose()
      router.refresh()
    })
  }

  const re = reauthErrorsOf(errors)

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{t.add.title}</DialogTitle>
        <DialogDescription>{t.add.description}</DialogDescription>
      </DialogHeader>
      {warning && <GatewayWarning text={warning} />}
      <FieldGroup className="gap-5">
        <SegmentedControl<Method>
          value={method}
          onValueChange={(m) => {
            setMethod(m)
            setErrors({})
            setError(null)
          }}
          ariaLabel={t.add.methodLabel}
          fill="always"
          options={[
            { value: "oauth", label: t.add.methodOauth },
            { value: "token", label: t.add.methodToken },
          ]}
        />

        {method === "oauth" ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              {t.add.oauthRecommended}
            </p>
            {!fake && <Steps items={t.add.oauthSteps} />}
            {oauth ? (
              <div className="flex flex-col gap-2">
                {fake ? (
                  <>
                    <p className="text-sm text-muted-foreground">
                      {t.add.fakeOauthNote}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-10 w-full sm:w-auto"
                      onClick={() =>
                        setCallback(
                          `https://platform.openai.com/auth/callback?code=fake_oauth_code_for_testing_only&state=${oauth.sessionId}.x`
                        )
                      }
                    >
                      {t.add.fakeOauthFill}
                    </Button>
                  </>
                ) : (
                  <Button
                    asChild
                    variant="outline"
                    className="h-10 w-full sm:w-auto"
                  >
                    <a
                      href={oauth.authorizeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <HugeiconsIcon
                        icon={ArrowUpRight01Icon}
                        strokeWidth={2}
                        aria-hidden
                      />
                      {t.add.oauthOpen}
                    </a>
                  </Button>
                )}
                <p className="text-[13px] text-muted-foreground">
                  {t.add.oauthExpires(formatVnShort(oauth.expiresAt))}{" "}
                  <button
                    type="button"
                    onClick={startLink}
                    disabled={starting}
                    className="font-medium text-brand-ink underline-offset-4 hover:underline pointer-coarse:py-2"
                  >
                    {t.add.oauthRestart}
                  </button>
                </p>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="h-10 w-full sm:w-auto"
                onClick={startLink}
                disabled={starting}
              >
                {starting ? (
                  <Spinner aria-hidden />
                ) : (
                  <HugeiconsIcon
                    icon={Login03Icon}
                    strokeWidth={2}
                    aria-hidden
                  />
                )}
                {starting ? t.add.oauthStarting : t.add.oauthStart}
              </Button>
            )}
            <Field data-invalid={!!errors.callback || undefined}>
              <FieldLabel htmlFor="chatgpt-callback">
                {t.add.callback}
              </FieldLabel>
              <SecretInput
                id="chatgpt-callback"
                multiline
                rows={3}
                value={callback}
                onChange={(e) => setCallback(e.target.value)}
                placeholder={t.add.callbackPlaceholder}
                disabled={!oauth}
                aria-invalid={!!errors.callback || undefined}
              />
              {errors.callback && <FieldError>{errors.callback}</FieldError>}
            </Field>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <Steps items={t.add.tokenSteps} />
            <Button asChild variant="outline" className="h-10 w-full sm:w-auto">
              <a
                href="https://chatgpt.com/api/auth/session"
                target="_blank"
                rel="noopener noreferrer"
              >
                <HugeiconsIcon
                  icon={ArrowUpRight01Icon}
                  strokeWidth={2}
                  aria-hidden
                />
                {t.add.tokenOpen}
              </a>
            </Button>
            <Field data-invalid={!!errors.accessToken || undefined}>
              <FieldLabel htmlFor="chatgpt-token">{t.add.token}</FieldLabel>
              <SecretInput
                id="chatgpt-token"
                multiline
                rows={4}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                aria-invalid={!!errors.accessToken || undefined}
                aria-describedby="chatgpt-token-warning"
              />
              <FieldDescription
                id="chatgpt-token-warning"
                className="text-warning-strong"
              >
                {t.add.tokenWarning}
              </FieldDescription>
              {errors.accessToken && (
                <FieldError>{errors.accessToken}</FieldError>
              )}
            </Field>
          </div>
        )}

        <RiskBox
          id="chatgpt-risk"
          accepted={risk}
          onAcceptedChange={setRisk}
          error={errors.riskAccepted}
        />
        <ReauthBlock
          idPrefix="chatgpt-add-reauth"
          twoFactorEnabled={actorTwoFactor}
          value={reauth}
          onChange={setReauth}
          errors={re}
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
        <Button
          type="submit"
          disabled={pending || (method === "oauth" && !oauth)}
        >
          {pending && <Spinner aria-hidden />}
          {pending ? t.add.submitting : t.add.submit}
        </Button>
      </DialogFooter>
    </form>
  )
}
