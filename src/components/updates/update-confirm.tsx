"use client"

// "Cập nhật ngay" -> re-authentication (password + TOTP when 2FA is on) -> the server queues the request for the
// updater. Adapted from Ads-Agent-Simple src/components/settings/update-confirm.tsx (v0.19.0).
import { toast } from "sonner"

import { ReauthDialog } from "@/components/app"
import { updates as t } from "@/lib/i18n/vi/updates"
import type { LatestRelease } from "@/lib/update-types"
import { displayVersion } from "@/lib/version"

import type { UpdateActions } from "./types"

export function UpdateConfirmDialog({
  open,
  onOpenChange,
  latest,
  current,
  twoFactorEnabled,
  start,
  onStarted,
  onFailed,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  latest: LatestRelease
  current: string
  twoFactorEnabled: boolean
  start: UpdateActions["start"]
  onStarted: (requestId: string) => void
  onFailed: () => void
}) {
  const target = displayVersion(latest.version)
  return (
    <ReauthDialog
      open={open}
      onOpenChange={onOpenChange}
      twoFactorEnabled={twoFactorEnabled}
      idPrefix="update-reauth"
      texts={{
        title: t.apply.dialogTitle(target),
        description: t.apply.dialogDescription(displayVersion(current), target),
        submit: t.apply.submit,
        submitting: t.apply.submitting,
      }}
      onSubmit={(fields) => start({ targetVersion: latest.version, ...fields })}
      onSuccess={(data, message) => {
        toast.success(message ?? t.toast.started)
        onStarted(data.id)
      }}
      onFailure={() => {
        onFailed() // e.g. someone else started an update, or the latest release changed
      }}
    >
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-muted-foreground">
        {t.apply.points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </ReauthDialog>
  )
}
