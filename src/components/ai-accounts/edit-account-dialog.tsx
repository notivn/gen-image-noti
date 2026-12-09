"use client"

// "Sửa tên, model, ưu tiên" of one account: label, image model (gateway default or one of the models the gateway
// reports) and priority (lower = picked first by the scheduler).
import * as React from "react"
import { Alert02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { FieldGrid } from "@/components/app"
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { auth as tAuth } from "@/lib/i18n/vi/auth"
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"
import { common } from "@/lib/i18n/vi/common"
import { updateAccountSchema } from "@/lib/schemas/ai-accounts"
import { zodFieldErrors } from "@/lib/schemas/auth"

import type { AccountView, AiAccountActions } from "./types"

const DEFAULT = "__default__"

export function EditAccountDialog({
  account,
  models,
  open,
  onOpenChange,
  action,
}: {
  account: AccountView
  /** models the gateway reports (the current value is always offered too) */
  models: string[]
  open: boolean
  onOpenChange: (open: boolean) => void
  action: AiAccountActions["update"]
}) {
  const [pending, setPending] = React.useState(false)
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        {/* the form mounts on each open, so it always starts from the saved values */}
        <EditAccountForm
          account={account}
          models={models}
          action={action}
          onClose={() => onOpenChange(false)}
          onPendingChange={setPending}
        />
      </DialogContent>
    </Dialog>
  )
}

function EditAccountForm({
  account,
  models,
  action,
  onClose,
  onPendingChange,
}: {
  account: AccountView
  models: string[]
  action: AiAccountActions["update"]
  onClose: () => void
  onPendingChange: (pending: boolean) => void
}) {
  const router = useRouter()
  const [label, setLabel] = React.useState(account.label)
  const [model, setModel] = React.useState(account.defaultModel ?? DEFAULT)
  const [priority, setPriority] = React.useState(String(account.priority))
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startPending] = React.useTransition()

  const options = Array.from(
    new Set([
      ...models,
      ...(account.defaultModel ? [account.defaultModel] : []),
    ])
  )

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (pending) return
    const input = {
      id: account.id,
      label,
      priority: priority.trim() === "" ? Number.NaN : Number(priority),
      defaultModel: model === DEFAULT ? "" : model,
    }
    const parsed = updateAccountSchema.safeParse(input)
    if (!parsed.success) return setErrors(zodFieldErrors(parsed.error))
    setErrors({})
    setError(null)
    onPendingChange(true)
    startPending(async () => {
      const r = await action(input).catch(() => null)
      onPendingChange(false)
      if (!r) return setError(tAuth.errors.NETWORK)
      if (!r.ok) {
        setError(r.error)
        setErrors(r.fieldErrors ?? {})
        return
      }
      toast.success(r.message ?? t.edit.saved)
      onClose()
      router.refresh()
    })
  }

  const idp = `edit-${account.id}`
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{t.edit.title}</DialogTitle>
        <DialogDescription>{t.edit.description}</DialogDescription>
      </DialogHeader>
      <FieldGroup className="gap-5">
        <Field data-invalid={!!errors.label || undefined}>
          <FieldLabel htmlFor={`${idp}-label`}>{t.edit.label}</FieldLabel>
          <Input
            id={`${idp}-label`}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="h-10 text-base md:text-sm"
            autoComplete="off"
            maxLength={80}
            aria-invalid={!!errors.label || undefined}
          />
          <FieldError>{errors.label}</FieldError>
        </Field>
        <FieldGrid cols={2}>
          <Field data-invalid={!!errors.defaultModel || undefined}>
            <FieldLabel htmlFor={`${idp}-model`}>{t.edit.model}</FieldLabel>
            <Select value={model} onValueChange={setModel}>
              <SelectTrigger
                id={`${idp}-model`}
                className="w-full"
                aria-describedby={`${idp}-model-hint`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={DEFAULT}>{t.edit.modelDefault}</SelectItem>
                {options.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldDescription id={`${idp}-model-hint`}>
              {account.provider === "chatgpt"
                ? t.edit.modelHintChatgpt
                : t.edit.modelHintGemini}
            </FieldDescription>
            <FieldError>{errors.defaultModel}</FieldError>
          </Field>
          <Field data-invalid={!!errors.priority || undefined}>
            <FieldLabel htmlFor={`${idp}-priority`}>
              {t.edit.priority}
            </FieldLabel>
            <Input
              id={`${idp}-priority`}
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              inputMode="numeric"
              className="h-10 text-base tabular-nums md:text-sm"
              aria-invalid={!!errors.priority || undefined}
              aria-describedby={`${idp}-priority-hint`}
            />
            <FieldDescription id={`${idp}-priority-hint`}>
              {t.edit.priorityHint}
            </FieldDescription>
            <FieldError>{errors.priority}</FieldError>
          </Field>
        </FieldGrid>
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
          {pending ? t.edit.saving : t.edit.save}
        </Button>
      </DialogFooter>
    </form>
  )
}
