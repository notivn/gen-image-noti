// One batch in the Thư viện list / Tổng quan "Lô gần đây": up to 4 thumbnails, mode, template, progress, status.
// Server-safe (no client hooks). Thumbnails come from GET /api/media/[assetId] (access checked there).
import Image from "next/image"
import Link from "next/link"
import { Image02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { RelativeTime, StatusBadge } from "@/components/app"
import { library as t } from "@/lib/i18n/vi/library"
import type { BatchCard as BatchCardData } from "@/server/services/library"

export function mediaUrl(assetId: string) {
  return `/api/media/${assetId}`
}

function Thumbs({ ids }: { ids: string[] }) {
  if (ids.length === 0) {
    return (
      <div className="flex aspect-square w-full items-center justify-center rounded-2xl bg-muted text-muted-foreground">
        <HugeiconsIcon
          icon={Image02Icon}
          strokeWidth={1.75}
          className="size-8"
          aria-hidden
        />
      </div>
    )
  }
  return (
    <div
      className={cn(
        "grid aspect-square w-full gap-1 overflow-hidden rounded-2xl bg-muted",
        ids.length > 1 && "grid-cols-2"
      )}
    >
      {ids.slice(0, 4).map((id) => (
        <div key={id} className="relative min-h-0 overflow-hidden">
          <Image
            src={mediaUrl(id)}
            alt=""
            fill
            unoptimized
            sizes="(min-width: 1024px) 160px, 50vw"
            className="object-cover"
          />
        </div>
      ))}
    </div>
  )
}

export function BatchCard({
  batch,
  showOwner,
}: {
  batch: BatchCardData
  showOwner?: boolean
}) {
  const title = batch.templateName ?? t.card.untitled
  return (
    <Link
      href={`/library/${batch.id}`}
      aria-label={t.card.open(title)}
      className="group flex flex-col gap-3 rounded-3xl border bg-card p-3 transition-colors hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <Thumbs ids={batch.thumbAssetIds} />
      <div className="flex min-w-0 flex-col gap-1.5 px-1 pb-1">
        <div className="flex items-start justify-between gap-2">
          <p className="truncate text-sm leading-5 font-medium">{title}</p>
          <StatusBadge
            kind="batch"
            status={batch.status}
            className="shrink-0"
          />
        </div>
        <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] leading-5 text-muted-foreground">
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
        {(batch.status === "queued" || batch.status === "running") && (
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
        <p className="truncate text-[13px] leading-5 text-muted-foreground">
          <RelativeTime value={batch.createdAt} />
          {showOwner && batch.ownerName && ` ${t.card.by(batch.ownerName)}`}
        </p>
      </div>
    </Link>
  )
}

/** Responsive grid for BatchCard: 1 column on phones (product.md §4.4), up to 4 on wide screens. */
export function BatchGrid({
  children,
  label,
}: {
  children: React.ReactNode
  label: string
}) {
  return (
    <ul
      aria-label={label}
      className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
    >
      {children}
    </ul>
  )
}
