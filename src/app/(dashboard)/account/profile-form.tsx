"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useRouter } from "next/navigation"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"

import { FieldGrid } from "@/components/app"
import { PanelRow } from "@/components/app/panel"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import type { ActionResult } from "@/lib/action-result"
import { account as tAccount } from "@/lib/i18n/vi/account"
import { common } from "@/lib/i18n/vi/common"
import { profileSchema, type ProfileInput } from "@/lib/schemas/auth"

import { RoleBadge } from "../settings/users/role-badge"
import type { Role } from "../settings/users/types"
import { UserAvatar } from "../settings/users/user-avatar"

const t = tAccount.profile

export function ProfileForm({
  name,
  email,
  role,
  action,
}: {
  name: string
  email: string
  role: Role
  action: (input: unknown) => Promise<ActionResult>
}) {
  const router = useRouter()
  const form = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name },
  })

  const onSubmit = form.handleSubmit(async (values) => {
    const res = await action(values).catch(() => null)
    if (!res) return toast.error(common.networkError)
    if (!res.ok) {
      form.setError("name", { message: res.fieldErrors?.name ?? res.error })
      return
    }
    toast.success(res.message ?? t.savedToast)
    form.reset({ name: values.name.trim() })
    router.refresh()
  })

  const pending = form.formState.isSubmitting

  return (
    <div className="flex flex-col gap-5">
      {/* identity: who you are signed in as (email + role are not editable); the Tạo ảnh slot row look */}
      <div className="flex flex-col gap-1.5">
        <PanelRow
          media={
            <UserAvatar
              name={name}
              email={email}
              admin={role === "admin"}
              className="size-12 text-sm"
            />
          }
          title={name || email}
          badges={<RoleBadge role={role} />}
          meta={<span data-testid="profile-email">{email}</span>}
        />
        <p className="text-[13px] text-pretty text-muted-foreground">
          {t.emailHint}
        </p>
      </div>

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        <FieldGroup className="gap-4">
          {/* a short field: half the card on wide screens instead of a full-width row */}
          <FieldGrid cols={2}>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="profile-name">{t.name}</FieldLabel>
                  <Input
                    {...field}
                    id="profile-name"
                    className="h-10"
                    autoComplete="name"
                    aria-invalid={fieldState.invalid || undefined}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </FieldGrid>
        </FieldGroup>
        <div className="flex sm:justify-end">
          <Button
            type="submit"
            variant="brand"
            className="h-10 w-full px-5 sm:w-auto"
            disabled={pending || !form.formState.isDirty}
          >
            {pending && <Spinner aria-hidden />}
            {pending ? t.saving : t.save}
          </Button>
        </div>
      </form>
    </div>
  )
}
