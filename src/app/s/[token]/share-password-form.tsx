"use client"
// Password prompt of a share link in mode "password". The action sets the signed unlock cookie (this link's path
// only) and the page is rendered again with the image. Wrong passwords are rate-limited on the server.
import * as React from "react"
import { useRouter } from "next/navigation"
import { LockPasswordIcon } from "@hugeicons/core-free-icons"

import { SecretInput } from "@/components/app"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import type { ActionResult } from "@/lib/action-result"
import { common } from "@/lib/i18n/vi/common"
import { shareLinks as t } from "@/lib/i18n/vi/share-links"

import { ShareCard } from "./share-frame"

export function SharePasswordForm({
  token,
  unlock,
}: {
  token: string
  unlock: (input: unknown) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [password, setPassword] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)
  const inputRef = React.useRef<HTMLInputElement | null>(null)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!password || pending) return
    setPending(true)
    setError(null)
    try {
      const res = await unlock({ token, password })
      if (res.ok) {
        router.refresh()
        return
      }
      setError(res.error)
      inputRef.current?.select()
    } catch {
      setError(common.networkError)
    } finally {
      setPending(false)
    }
  }

  return (
    <ShareCard
      icon={LockPasswordIcon}
      title={t.public.passwordTitle}
      description={t.public.passwordDescription}
    >
      <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4 text-left">
        <Field data-invalid={error ? true : undefined}>
          <FieldLabel htmlFor="share-password">
            {t.public.passwordLabel}
          </FieldLabel>
          <SecretInput
            id="share-password"
            ref={(el) => {
              inputRef.current = el as HTMLInputElement | null
            }}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
            aria-invalid={error ? true : undefined}
            inputClassName="text-base sm:text-sm"
          />
          {error && <FieldError>{error}</FieldError>}
        </Field>
        <Button
          type="submit"
          variant="brand"
          className="h-11 w-full"
          disabled={pending || !password}
        >
          {pending && <Spinner aria-hidden />}
          {pending ? t.public.submitting : t.public.submit}
        </Button>
      </form>
    </ShareCard>
  )
}
