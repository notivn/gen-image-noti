"use client"

// Cards of /settings/updates: version, release notes, progress (+ technical log tail), history, updater. Each one is a
// Panel (Tạo ảnh card language: header strip with title + one-line hint, padded body).
// Adapted from Ads-Agent-Simple src/components/settings/update-cards.tsx (v0.19.0): release mode only, ToneBadge
// instead of the Ads status kinds, log tail toggle, manual commands with a copy button.
import * as React from "react"
import {
  Alert02Icon,
  AlertCircleIcon,
  ArrowTurnBackwardIcon,
  CheckmarkCircle02Icon,
  LinkSquare02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { EmptyState, Panel, RelativeTime, ToneBadge } from "@/components/app"
import type { StatusTone } from "@/components/app/status"
import { useCopy } from "@/components/app/use-copy"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { formatDateTime } from "@/lib/format"
import { common } from "@/lib/i18n/vi/common"
import { updates as t } from "@/lib/i18n/vi/updates"
import { noEmDash } from "@/lib/text-safety"
import type {
  LatestRelease,
  UpdateRequestStatus,
  UpdateRequestView,
  UpdateStatus,
} from "@/lib/update-types"
import { displayVersion } from "@/lib/version"

import {
  isFinished,
  safeReleaseUrl,
  stepRows,
  type StepState,
} from "./update-steps"
import type { LinkState } from "./use-update-status"

const REQUEST_TONE: Record<UpdateRequestStatus, StatusTone> = {
  pending: "neutral",
  running: "info",
  succeeded: "success",
  failed: "danger",
  rolled_back: "warning",
}

export function RequestStatusBadge({
  status,
}: {
  status: UpdateRequestStatus
}) {
  return <ToneBadge tone={REQUEST_TONE[status]}>{t.status[status]}</ToneBadge>
}

function VersionCode({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs">
      {children}
    </code>
  )
}

export function VersionCard({
  status,
  checking = false,
}: {
  status: UpdateStatus
  checking?: boolean
}) {
  const { latest, current } = status
  // "no release yet" is not a failure: nothing newer exists, so it reads as up to date (neutral, not red).
  // checkError carries only the message: compared with the same i18n constant the server stores (check.ts)
  const noRelease = status.checkError?.code === "no_release"
  const failed = status.checkError && !noRelease ? status.checkError : null
  const upToDate =
    status.currentIsRelease && !status.hasUpdate && (!!latest || noRelease)
  const lastCheckedAt = latest?.checkedAt ?? status.checkError?.at ?? null
  return (
    <Panel
      title={t.versionCard.title}
      hint={t.versionCard.hint}
      aside={
        status.hasUpdate ? (
          <ToneBadge tone="warning">{t.menu.badgeNew}</ToneBadge>
        ) : status.currentIsRelease && latest ? (
          <ToneBadge tone="success">{t.menu.badgeUpToDate}</ToneBadge>
        ) : undefined
      }
    >
      {/* label left, value right, one row each (same rows as the Xử lý ảnh summary) */}
      <dl className="flex flex-col divide-y text-sm">
        <VersionRow label={t.versionCard.running}>
          <VersionCode>{displayVersion(current)}</VersionCode>
        </VersionRow>
        <VersionRow label={t.versionCard.latest}>
          {latest ? (
            <VersionCode>{displayVersion(latest.version)}</VersionCode>
          ) : (
            <span className="text-muted-foreground">
              {noRelease
                ? t.versionCard.noRelease
                : failed
                  ? t.versionCard.latestUnknown
                  : t.versionCard.neverChecked}
            </span>
          )}
        </VersionRow>
        {latest?.publishedAt && (
          <VersionRow label={t.versionCard.published}>
            {formatDateTime(latest.publishedAt)}
          </VersionRow>
        )}
        {lastCheckedAt && (
          <VersionRow label={t.versionCard.lastChecked}>
            <RelativeTime value={lastCheckedAt} />
          </VersionRow>
        )}
      </dl>

      <p
        aria-live="polite"
        className={cn(
          "flex items-center gap-2 text-[13px] text-muted-foreground",
          !checking && "sr-only"
        )}
      >
        {checking && (
          <>
            <Spinner className="size-3.5" aria-hidden />
            {t.versionCard.checking}
          </>
        )}
      </p>

      {!status.currentIsRelease && (
        <Alert className="border-info/40 bg-info/10">
          <AlertDescription className="text-info-strong">
            {t.versionCard.devBuild}
          </AlertDescription>
        </Alert>
      )}
      {upToDate && !checking && (
        <p className="flex items-start gap-2 text-sm">
          <HugeiconsIcon
            icon={CheckmarkCircle02Icon}
            strokeWidth={2}
            className="mt-0.5 size-4 shrink-0 text-success-strong"
            aria-hidden
          />
          <span>
            {t.versionCard.upToDate}
            {noRelease && (
              <span className="block text-[13px] text-muted-foreground">
                {t.versionCard.noReleaseHint}
              </span>
            )}
          </span>
        </p>
      )}
      {failed && (
        <Alert variant="destructive">
          <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} aria-hidden />
          <AlertTitle>
            {t.versionCard.checkErrorTitle(formatDateTime(failed.at))}
          </AlertTitle>
          <AlertDescription>{failed.message}</AlertDescription>
        </Alert>
      )}
      {status.currentIsRelease && !latest && !status.checkError && (
        <p className="text-[13px] text-muted-foreground">
          {t.versionCard.noLatest}
        </p>
      )}
      {status.hasUpdate &&
        status.blockReason &&
        status.blockReason !== "no_update" && (
          <p
            id="update-block-reason"
            className="text-[13px] text-muted-foreground"
          >
            {t.apply.blocked[status.blockReason]}
          </p>
        )}
    </Panel>
  )
}

function VersionRow({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-wrap items-center justify-end gap-2 text-right font-medium">
        {children}
      </dd>
    </div>
  )
}

/** Release notes are plain text from GitHub: an escaped text node (whitespace preserved), never HTML. */
export function ReleaseNotesCard({ latest }: { latest: LatestRelease }) {
  const url = safeReleaseUrl(latest.url)
  const title = t.release.title(displayVersion(latest.version))
  return (
    <Panel title={title} hint={t.release.hint} bodyClassName="gap-3">
      {latest.notes ? (
        <pre
          tabIndex={0}
          aria-label={title}
          className="max-h-80 overflow-y-auto rounded-xl bg-muted/50 p-3 font-sans text-sm leading-6 break-words whitespace-pre-wrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {noEmDash(latest.notes)}
        </pre>
      ) : (
        <p className="text-sm text-muted-foreground">{t.release.empty}</p>
      )}
      {url && (
        <div>
          <Button className="h-10 md:h-9" variant="outline" size="sm" asChild>
            <a href={url} target="_blank" rel="noopener noreferrer">
              {t.release.viewOnGithub}
              <span className="sr-only"> {t.release.newTab}</span>
              <HugeiconsIcon
                icon={LinkSquare02Icon}
                strokeWidth={2}
                data-icon="inline-end"
                aria-hidden
              />
            </a>
          </Button>
        </div>
      )}
    </Panel>
  )
}

function StepIcon({ state }: { state: StepState }) {
  if (state === "current")
    return <Spinner className="size-5 text-brand-ink" aria-hidden />
  if (state === "done")
    return (
      <HugeiconsIcon
        icon={CheckmarkCircle02Icon}
        strokeWidth={2}
        className="size-5 text-success-strong"
        aria-hidden
      />
    )
  if (state === "failed")
    return (
      <HugeiconsIcon
        icon={AlertCircleIcon}
        strokeWidth={2}
        className="size-5 text-destructive"
        aria-hidden
      />
    )
  return (
    <span
      aria-hidden
      className="size-5 rounded-full border-2 border-muted-foreground/30"
    />
  )
}

/** Redacted technical log tail of the open request (written by the updater), collapsed by default. */
function LogTail({ log }: { log: string | null | undefined }) {
  const [open, setOpen] = React.useState(false)
  const id = React.useId()
  const ref = React.useRef<HTMLPreElement>(null)
  React.useEffect(() => {
    if (open && ref.current) ref.current.scrollTop = ref.current.scrollHeight
  }, [open, log])
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 h-10 md:h-8"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? t.progress.hideLog : t.progress.showLog}
        </Button>
      </div>
      {open && (
        <pre
          id={id}
          ref={ref}
          tabIndex={0}
          aria-label={t.progress.logLabel}
          className="max-h-72 overflow-auto rounded-xl bg-muted p-3 font-mono text-xs leading-5 whitespace-pre outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {log && log.trim() ? log : t.progress.logEmpty}
        </pre>
      )}
    </div>
  )
}

/** Step list + outcome of one request. */
export function ProgressBody({
  req,
  link,
  onReload,
}: {
  req: UpdateRequestView
  link: LinkState
  onReload: () => void
}) {
  const rows = stepRows(req)
  const finished = isFinished(req.status)
  return (
    <div className="flex flex-col gap-4">
      <div aria-live="polite" className="flex flex-col gap-4">
        {req.status === "pending" && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner aria-hidden />
            {t.progress.pending}
          </p>
        )}
        <ol className="flex flex-col gap-2.5">
          {rows.map((r) => (
            <li
              key={r.step}
              aria-current={r.state === "current" ? "step" : undefined}
              className={cn(
                "flex items-center gap-3 text-sm",
                r.state === "todo" && "text-muted-foreground",
                r.state === "current" && "font-medium",
                r.state === "failed" && "font-medium text-destructive"
              )}
            >
              <StepIcon state={r.state} />
              <span className="flex-1">{t.steps[r.step]}</span>
              <span className="text-xs text-muted-foreground">
                {t.progress.stepState[r.state]}
              </span>
            </li>
          ))}
        </ol>
      </div>

      {link === "reconnecting" && !finished && (
        <p
          role="status"
          className="flex items-center gap-2 text-[13px] text-muted-foreground"
        >
          <Spinner aria-hidden />
          {t.progress.reconnecting}
        </p>
      )}
      {link === "session_ended" && (
        <Alert className="border-warning/40 bg-warning/10">
          <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
          <AlertDescription className="flex flex-wrap items-center gap-3 text-warning-strong">
            {t.progress.sessionEnded}
            <Button
              className="h-10 md:h-8"
              variant="outline"
              size="sm"
              onClick={onReload}
            >
              {t.progress.reload}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {req.status === "succeeded" && (
        <Alert className="border-success/40 bg-success/10">
          <HugeiconsIcon
            icon={CheckmarkCircle02Icon}
            strokeWidth={2}
            aria-hidden
          />
          <AlertDescription className="text-success-strong">
            {t.progress.succeeded(displayVersion(req.targetVersion))}
          </AlertDescription>
        </Alert>
      )}
      {req.status === "failed" && (
        <Alert variant="destructive">
          <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} aria-hidden />
          <AlertTitle>{t.progress.failed}</AlertTitle>
          <AlertDescription>
            {req.message ?? t.progress.noMessage}
          </AlertDescription>
        </Alert>
      )}
      {req.status === "rolled_back" && (
        <Alert className="border-warning/40 bg-warning/10">
          <HugeiconsIcon
            icon={ArrowTurnBackwardIcon}
            strokeWidth={2}
            aria-hidden
          />
          <AlertTitle className="text-warning-strong">
            {t.progress.rolledBack}
          </AlertTitle>
          <AlertDescription className="text-warning-strong">
            {req.message ?? t.progress.noMessage}
          </AlertDescription>
        </Alert>
      )}
      {req.log !== undefined && req.status !== "pending" && (
        <LogTail log={req.log} />
      )}
    </div>
  )
}

export function ProgressCard({
  req,
  link,
  onReload,
}: {
  req: UpdateRequestView
  link: LinkState
  onReload: () => void
}) {
  return (
    <Panel
      data-slot="update-progress"
      title={t.progress.title}
      hint={t.progress.description(
        displayVersion(req.fromVersion),
        displayVersion(req.targetVersion)
      )}
      aside={<RequestStatusBadge status={req.status} />}
    >
      <ProgressBody req={req} link={link} onReload={onReload} />
    </Panel>
  )
}

export function HistoryCard({
  history,
  emptyAction,
}: {
  history: UpdateRequestView[]
  emptyAction?: React.ReactNode
}) {
  return (
    <Panel title={t.history.title} hint={t.history.description}>
      {history.length === 0 ? (
        <EmptyState
          title={t.history.empty}
          description={t.history.emptyDescription}
          action={emptyAction}
          bordered
          className="py-8"
        />
      ) : (
        <ul className="flex flex-col divide-y">
          {history.map((h) => (
            <li
              key={h.id}
              className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm tabular-nums">
                  {t.history.fromTo(
                    displayVersion(h.fromVersion),
                    displayVersion(h.targetVersion)
                  )}
                </span>
                <RequestStatusBadge status={h.status} />
              </div>
              <p className="text-[13px] text-muted-foreground">
                <RelativeTime value={h.finishedAt ?? h.createdAt} />
                {h.requestedBy ? ` · ${t.history.by(h.requestedBy)}` : ""}
              </p>
              {h.message && (
                <p className="text-[13px] break-words text-muted-foreground">
                  {h.message}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

/** Shell commands for a manual update (one per line, scroll sideways on a phone) + copy button. */
export function ManualUpdateCommands({
  commands,
}: {
  commands: readonly string[] | null
}) {
  const { copied, copy } = useCopy()
  const text = commands && commands.length > 0 ? commands.join("\n") : null
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-medium">{t.updater.manualTitle}</h3>
      <ol className="list-decimal space-y-1 pl-5 text-[13px] text-muted-foreground">
        {t.updater.manualSteps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      {text ? (
        <>
          <pre
            tabIndex={0}
            className="overflow-x-auto rounded-xl bg-muted p-3 font-mono text-xs leading-5 whitespace-pre outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {text}
          </pre>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10 md:h-8"
              onClick={() => void copy(text)}
            >
              {copied ? common.copied : common.copy}
            </Button>
          </div>
        </>
      ) : (
        <p className="text-[13px] text-muted-foreground">
          {t.updater.manualNothing}
        </p>
      )}
    </div>
  )
}

/** Badge of the updater service (header strip of the "Bộ cập nhật" column). */
export function UpdaterBadge({ online }: { online: boolean }) {
  return (
    <ToneBadge tone={online ? "success" : "neutral"}>
      {online ? t.updater.online : t.updater.offline}
    </ToneBadge>
  )
}

/** Body of the "Bộ cập nhật" inspector column (title, badge and hint are its header strip). */
export function UpdaterBody({
  updater,
  manualCommands,
}: {
  updater: UpdateStatus["updater"]
  manualCommands: readonly string[] | null
}) {
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="text-pretty">
        {updater.online ? t.updater.onlineHint : t.updater.offlineHint}
      </p>
      {updater.online ? (
        <p className="text-[13px] text-muted-foreground">
          {updater.version
            ? `${t.updater.onlineVersion(displayVersion(updater.version))} · `
            : ""}
          {t.updater.lastSeen}:{" "}
          <RelativeTime value={updater.lastSeenAt} refreshMs={15_000} />
        </p>
      ) : (
        <>
          <ManualUpdateCommands commands={manualCommands} />
          <div className="flex flex-col gap-2 border-t pt-4">
            <h3 className="font-medium">{t.updater.enableTitle}</h3>
            <ol className="list-decimal space-y-1 pl-5 text-[13px] text-muted-foreground">
              {t.updater.enableSteps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </div>
        </>
      )}
      <p className="border-t pt-3 text-xs text-muted-foreground">
        {t.updater.note}
      </p>
    </div>
  )
}
