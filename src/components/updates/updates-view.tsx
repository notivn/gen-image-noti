"use client"

// /settings/updates: version, release notes, live progress (+ log tail), history (10), updater status, the page's one
// brand button ("Cập nhật lên vX" when a newer release is known, otherwise "Kiểm tra ngay").
// Tạo ảnh layout: progress across the top while an update runs; Phiên bản + ghi chú | Lịch sử (xl) in the middle;
// a sticky "Bộ cập nhật" inspector on the right (lg+). Phones: one column in that order.
// Adapted from Ads-Agent-Simple src/components/settings/updates-view.tsx (v0.19.0); server actions arrive as props.
import * as React from "react"
import { RefreshIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { Inspector, PageHeader } from "@/components/app"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { updates as t } from "@/lib/i18n/vi/updates"
import type { UpdateStatus } from "@/lib/update-types"
import { displayVersion } from "@/lib/version"

import type { UpdateActions } from "./types"
import {
  HistoryCard,
  ProgressCard,
  ReleaseNotesCard,
  UpdaterBadge,
  UpdaterBody,
  VersionCard,
} from "./update-cards"
import { UpdateConfirmDialog } from "./update-confirm"
import {
  progressOf,
  useReloadWhenUpdated,
  useUpdateStatus,
} from "./use-update-status"

export function UpdatesView({
  initial,
  twoFactorEnabled,
  actions,
}: {
  initial: UpdateStatus
  twoFactorEnabled: boolean
  actions: UpdateActions
}) {
  const { status, link, versionChanged, watchedId, watch, refresh, apply } =
    useUpdateStatus(initial)
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const [checking, startCheck] = React.useTransition()
  const latest = status.latest
  const { progress, watching } = progressOf(status, watchedId)
  useReloadWhenUpdated(
    watching && (progress?.status === "succeeded" || versionChanged)
  )

  const runCheck = () =>
    startCheck(async () => {
      const r = await actions.check().catch(() => null)
      if (!r) {
        toast.error(t.errors.checkGeneric)
        return
      }
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      apply(r.data.status)
      // no release yet = nothing newer than the running version, not a failure
      if (r.data.error && r.data.status.checkError?.code === "no_release")
        toast.success(t.toast.checkedLatest)
      else if (r.data.error) toast.error(r.data.error)
      else if (r.message) toast.success(r.message)
    })

  const canUpdate = status.hasUpdate && !!latest && status.blockReason === null
  const checkButton = (variant: "brand" | "outline") => (
    <Button
      className="h-10 md:h-9"
      variant={variant}
      onClick={runCheck}
      disabled={checking}
    >
      {checking ? (
        <Spinner data-icon="inline-start" aria-hidden />
      ) : (
        <HugeiconsIcon
          icon={RefreshIcon}
          strokeWidth={2}
          data-icon="inline-start"
          aria-hidden
        />
      )}
      {checking ? t.versionCard.checking : t.versionCard.check}
    </Button>
  )

  return (
    <>
      <PageHeader
        title={t.title}
        description={t.description}
        primaryAction={
          status.hasUpdate && latest ? (
            <Button
              className="h-10 md:h-9"
              variant="brand"
              disabled={!canUpdate}
              aria-describedby={
                status.blockReason ? "update-block-reason" : undefined
              }
              onClick={() => setConfirmOpen(true)}
            >
              {status.active
                ? t.apply.updating
                : t.apply.buttonTo(displayVersion(latest.version))}
            </Button>
          ) : (
            checkButton("brand")
          )
        }
        actionsExtra={status.hasUpdate ? checkButton("outline") : undefined}
      />

      <div className="flex flex-col gap-4 lg:gap-5">
        {progress && watching && (
          <ProgressCard
            req={progress}
            link={link}
            onReload={() => window.location.reload()}
          />
        )}
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_22rem]">
          <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1 lg:gap-5">
            <VersionCard status={status} checking={checking} />
            {latest && <ReleaseNotesCard latest={latest} />}
          </div>
          {/* no second "Kiểm tra" here: the header button is the page's only check action */}
          <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-2 lg:gap-5 xl:col-start-2 xl:row-start-1">
            <HistoryCard history={status.history} />
          </div>
          <Inspector
            label={t.updater.title}
            title={t.updater.title}
            hint={t.updater.hint}
            aside={<UpdaterBadge online={status.updater.online} />}
            className="lg:col-start-2 lg:row-span-2 lg:row-start-1 xl:col-start-3"
          >
            <UpdaterBody
              updater={status.updater}
              manualCommands={status.manualCommands}
            />
          </Inspector>
        </div>
      </div>

      {latest && (
        <UpdateConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          latest={latest}
          current={status.current}
          twoFactorEnabled={twoFactorEnabled}
          start={actions.start}
          onStarted={watch}
          onFailed={() => void refresh()}
        />
      )}
    </>
  )
}
