// One batch in the Thư viện list / Tổng quan "Lô gần đây": up to 4 thumbnails (or the input photo while there is no
// result yet), the input photo as a small inset, title (custom name or template, 2 lines), mode, progress, status,
// the note / scene text, folder + tags, the creation date-time (absolute + relative), and for failures the first
// reason + the next step ("Thử lại", or "Sửa mô tả và tạo lại" when the AI refused it).
// Server-safe (no client hooks; the retry button is a client island). The whole card opens the batch (stretched
// link); the failure action sits above it. Thumbnails come from GET /api/media/[assetId] (access checked there).
import Image from "next/image"
import Link from "next/link"
import {
  Alert02Icon,
  Edit02Icon,
  Image02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { RelativeTime, StatusBadge } from "@/components/app"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { batchTitle } from "@/lib/batch-title"
import { library as t } from "@/lib/i18n/vi/library"
import type { BatchCard as BatchCardData } from "@/server/services/library"

import { BatchCardRetry, type RetryFailedAction } from "./batch-card-retry"
import { BatchCreatedAt, BatchFolderLabel, BatchTagChips } from "./batch-meta"
import { isTerminalBatch, studioPrefillHref } from "./batch-poll"

export function mediaUrl(assetId: string) {
  return `/api/media/${assetId}`
}

function Thumb({ id, sizes }: { id: string; sizes: string }) {
  return (
    <Image
      src={mediaUrl(id)}
      alt=""
      fill
      unoptimized
      sizes={sizes}
      className="object-cover"
    />
  )
}

function Media({ batch }: { batch: BatchCardData }) {
  const ids = batch.thumbAssetIds
  const running = !isTerminalBatch(batch.status)
  if (ids.length === 0) {
    // no result yet (running, failed, cancelled): show what the batch started from instead of an empty box
    return (
      <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-muted">
        {batch.inputAssetId ? (
          <div
            className={cn(
              "absolute inset-0",
              !running && "opacity-60 grayscale-[35%]"
            )}
          >
            <Thumb
              id={batch.inputAssetId}
              sizes="(min-width: 1024px) 320px, 100vw"
            />
          </div>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-muted-foreground">
            <HugeiconsIcon
              icon={Image02Icon}
              strokeWidth={1.75}
              className="size-8"
              aria-hidden
            />
          </div>
        )}
        <span className="absolute bottom-2 left-2 inline-flex items-center gap-1.5 rounded-full bg-background/85 px-2.5 py-1 text-xs font-medium backdrop-blur">
          {running && <Spinner className="size-3.5" aria-hidden />}
          {running
            ? t.card.running(batch.doneCount, batch.count)
            : t.card.noOutputYet}
        </span>
      </div>
    )
  }
  return (
    <div className="relative">
      <div
        className={cn(
          "grid aspect-square w-full gap-1 overflow-hidden rounded-xl bg-muted",
          ids.length > 1 && "grid-cols-2"
        )}
      >
        {ids.slice(0, 4).map((id) => (
          <div key={id} className="relative min-h-0 overflow-hidden">
            <Thumb id={id} sizes="(min-width: 1024px) 160px, 50vw" />
          </div>
        ))}
      </div>
      {batch.inputAssetId && (
        // the photo the batch started from, small (results first)
        <div className="absolute bottom-2 left-2 size-12 overflow-hidden rounded-lg bg-muted shadow-sm ring-2 ring-card">
          <Thumb id={batch.inputAssetId} sizes="48px" />
        </div>
      )}
    </div>
  )
}

export function BatchCard({
  batch,
  showOwner,
  retryFailed,
  timeZone,
}: {
  batch: BatchCardData
  showOwner?: boolean
  /** server action for "Thử lại" on failed cards; without it the card links to the batch page instead */
  retryFailed?: RetryFailedAction
  /** APP_TIMEZONE for the absolute creation time */
  timeZone?: string
}) {
  const title = batchTitle(batch)
  const running = !isTerminalBatch(batch.status)
  const failure = !running ? batch.failure : null
  return (
    // flat tile (no frame of its own): the thumbnails + text, a soft background on hover / focus
    <div className="group relative flex h-full flex-col gap-2.5 rounded-2xl p-2 transition-colors hover:bg-muted/60 has-[[data-card-link]:focus-visible]:bg-muted/60 has-[[data-card-link]:focus-visible]:ring-[3px] has-[[data-card-link]:focus-visible]:ring-ring/50">
      <Media batch={batch} />
      <div className="flex min-w-0 flex-1 flex-col gap-1 px-1 pb-0.5">
        <p className="line-clamp-2 text-sm leading-5 font-medium break-words">
          <Link
            href={`/library/${batch.id}`}
            aria-label={t.card.open(title)}
            data-card-link=""
            className="outline-none after:absolute after:inset-0 after:rounded-2xl"
          >
            {title}
          </Link>
        </p>
        {/* status first, then mode and progress: one line on every tile width */}
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] leading-5 text-muted-foreground">
          <StatusBadge
            kind="batch"
            status={batch.status}
            className="mr-0.5 shrink-0"
          />
          <span>{t.modes[batch.mode]}</span>
          <span aria-hidden>·</span>
          <span className="tabular-nums">
            {t.card.progress(batch.doneCount, batch.count)}
          </span>
          {batch.failedCount > 0 && (
            <>
              <span aria-hidden>·</span>
              <span className="text-destructive tabular-nums">
                {t.card.failed(batch.failedCount)}
              </span>
            </>
          )}
        </p>
        {batch.note && (
          <p className="line-clamp-1 text-[13px] leading-5 break-all text-foreground/80">
            {batch.note}
          </p>
        )}
        {running && (
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label={t.card.running(batch.doneCount, batch.count)}
            aria-valuemin={0}
            aria-valuemax={batch.count}
            aria-valuenow={batch.doneCount + batch.failedCount}
          >
            <div
              className="h-full rounded-full bg-info transition-[width]"
              style={{
                width: `${Math.round(((batch.doneCount + batch.failedCount) / Math.max(1, batch.count)) * 100)}%`,
              }}
            />
          </div>
        )}
        {failure && (
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-destructive/[0.06] py-1.5 pr-1.5 pl-2.5 text-destructive-strong">
            <HugeiconsIcon
              icon={Alert02Icon}
              strokeWidth={2}
              className="size-4 shrink-0"
              aria-hidden
            />
            <p
              className="min-w-0 flex-1 basis-36 truncate text-[13px] leading-5"
              title={failure.message}
            >
              {failure.message}
            </p>
            {batch.canManage &&
              (failure.editToRetry ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="relative z-10 ml-auto shrink-0 bg-card pointer-coarse:h-10"
                  asChild
                >
                  <Link
                    href={studioPrefillHref({
                      id: batch.id,
                      count: batch.failedCount,
                    })}
                  >
                    <HugeiconsIcon
                      icon={Edit02Icon}
                      strokeWidth={2}
                      data-icon="inline-start"
                      aria-hidden
                    />
                    {t.card.editRecreate}
                  </Link>
                </Button>
              ) : retryFailed ? (
                <BatchCardRetry
                  batchId={batch.id}
                  title={title}
                  retryFailed={retryFailed}
                />
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="relative z-10 shrink-0 bg-card pointer-coarse:h-10"
                  asChild
                >
                  <Link href={`/library/${batch.id}`}>
                    {t.card.openToRetry}
                  </Link>
                </Button>
              ))}
          </div>
        )}
        {(batch.folderName || batch.tags.length > 0) && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {batch.folderName && (
              <BatchFolderLabel name={batch.folderName} className="max-w-48" />
            )}
            <BatchTagChips tags={batch.tags} />
          </div>
        )}
        {/* date · relative time (each part kept whole, a wrap never starts with "·"), the owner on its own line */}
        <div className="mt-auto flex min-w-0 flex-col text-[13px] leading-5 text-muted-foreground">
          <p className="flex flex-wrap items-center gap-x-1.5">
            <span className="whitespace-nowrap">
              <BatchCreatedAt value={batch.createdAt} timeZone={timeZone} />
              <span aria-hidden> ·</span>
            </span>
            <span className="whitespace-nowrap">
              <RelativeTime value={batch.createdAt} />
            </span>
          </p>
          {showOwner && batch.ownerName && (
            <p className="truncate">{t.card.by(batch.ownerName)}</p>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Responsive grid for BatchCard: 1 column on phones (product.md §4.4), then as many ~13-17rem columns as its area is
 * wide (container query: the same grid sits in the wide Thư viện results and the Tổng quan main column), up to 8.
 * The flat tiles carry their own p-2 (hover background): the -m-2 lines their thumbnails up with the surrounding edge.
 */
export function BatchGrid({
  children,
  label,
}: {
  children: React.ReactNode
  label: string
}) {
  return (
    <div className="@container -m-2">
      <ul
        aria-label={label}
        className="grid grid-cols-1 gap-x-1 gap-y-2 lg:gap-x-2 @md:grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4 @6xl:grid-cols-5 @min-[86rem]:grid-cols-6 @min-[100rem]:grid-cols-7 @min-[116rem]:grid-cols-8"
      >
        {children}
      </ul>
    </div>
  )
}
