// "Danh sách" view of /library: one row per batch with a small input thumbnail, display name, tags, folder, image
// counts + status, owner (team view) and the absolute creation date-time. Narrow list (container query): stacked rows (thumbnail left, the
// facts in lines under the name, no horizontal scroll). @2xl+: aligned columns with a header row; the folder and owner
// columns appear from @5xl (below they sit under the name). The whole row opens the batch (stretched link).
// Server-safe (no hooks).
import Image from "next/image"
import Link from "next/link"
import { Image02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { StatusBadge } from "@/components/app"
import { batchTitle } from "@/lib/batch-title"
import { library as t } from "@/lib/i18n/vi/library"
import type { BatchCard as BatchCardData } from "@/server/services/library"

import { mediaUrl } from "./batch-card"
import { BatchCreatedAt, BatchFolderLabel, BatchTagChips } from "./batch-meta"

const COLS = "@2xl:grid-cols-[3.5rem_minmax(0,1fr)_9rem_8.5rem]"
const COLS_LG = "@5xl:grid-cols-[3.5rem_minmax(0,1fr)_10rem_9rem_8.5rem]"
const COLS_LG_OWNER =
  "@5xl:grid-cols-[3.5rem_minmax(0,1fr)_10rem_9rem_8rem_8.5rem]"

function Counts({ batch }: { batch: BatchCardData }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 text-[13px] leading-5 text-muted-foreground tabular-nums">
      <span>{t.card.progress(batch.doneCount, batch.count)}</span>
      {batch.failedCount > 0 && (
        <span className="text-destructive">
          {t.card.failed(batch.failedCount)}
        </span>
      )}
    </span>
  )
}

export function BatchRow({
  batch,
  showOwner,
  timeZone,
}: {
  batch: BatchCardData
  showOwner?: boolean
  timeZone?: string
}) {
  const title = batchTitle(batch)
  const thumb = batch.inputAssetId ?? batch.thumbAssetIds[0] ?? null
  return (
    <div
      className={cn(
        "relative flex gap-3 p-3 transition-colors hover:bg-muted/40 has-[[data-row-link]:focus-visible]:ring-[3px] has-[[data-row-link]:focus-visible]:ring-ring/50 has-[[data-row-link]:focus-visible]:ring-inset @2xl:grid @2xl:items-center @2xl:gap-4 @2xl:px-4",
        COLS,
        showOwner ? COLS_LG_OWNER : COLS_LG
      )}
    >
      <div className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-muted">
        {thumb ? (
          <Image
            src={mediaUrl(thumb)}
            alt=""
            fill
            unoptimized
            sizes="56px"
            className="object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-muted-foreground">
            <HugeiconsIcon
              icon={Image02Icon}
              strokeWidth={1.75}
              className="size-5"
              aria-hidden
            />
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="line-clamp-2 text-sm leading-5 font-medium break-words">
          <Link
            href={`/library/${batch.id}`}
            aria-label={t.card.open(title)}
            data-row-link=""
            className="outline-none after:absolute after:inset-0"
          >
            {title}
          </Link>
        </p>
        {/* phones: status + counts under the name */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 @2xl:hidden">
          <StatusBadge kind="batch" status={batch.status} />
          <Counts batch={batch} />
        </div>
        {(batch.folderName || batch.tags.length > 0) && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {batch.folderName && (
              <BatchFolderLabel
                name={batch.folderName}
                className="max-w-48 @5xl:hidden"
              />
            )}
            <BatchTagChips tags={batch.tags} max={4} />
          </div>
        )}
        {/* phones: date (+ owner) last */}
        <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] leading-5 text-muted-foreground @2xl:hidden">
          <BatchCreatedAt value={batch.createdAt} timeZone={timeZone} />
          {showOwner && batch.ownerName && (
            <>
              <span aria-hidden>·</span>
              <span className="min-w-0 truncate">
                {t.card.by(batch.ownerName)}
              </span>
            </>
          )}
        </p>
        {showOwner && batch.ownerName && (
          <p className="truncate text-[13px] leading-5 text-muted-foreground @max-2xl:hidden @5xl:hidden">
            {t.card.by(batch.ownerName)}
          </p>
        )}
      </div>

      <div className="min-w-0 @max-5xl:hidden">
        {batch.folderName ? (
          <BatchFolderLabel
            name={batch.folderName}
            className="text-sm text-foreground/80"
          />
        ) : (
          <span className="text-[13px] text-muted-foreground">
            {t.list.noFolder}
          </span>
        )}
      </div>

      <div className="flex min-w-0 flex-col items-start gap-1 @max-2xl:hidden">
        <StatusBadge kind="batch" status={batch.status} />
        <Counts batch={batch} />
      </div>

      {showOwner && (
        <p className="min-w-0 truncate text-sm text-foreground/80 @max-5xl:hidden">
          {batch.ownerName ?? "-"}
        </p>
      )}

      <p className="text-sm text-foreground/80 @max-2xl:hidden">
        <BatchCreatedAt value={batch.createdAt} timeZone={timeZone} />
      </p>
    </div>
  )
}

/** Header (md+) + rows; the parent passes the `<li>`s. */
export function BatchRowList({
  children,
  label,
  showOwner,
  flush,
}: {
  children: React.ReactNode
  label: string
  showOwner?: boolean
  /** edge to edge inside a Panel (no own card frame) */
  flush?: boolean
}) {
  return (
    <div
      className={
        flush
          ? "@container overflow-hidden"
          : "@container overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10"
      }
    >
      <div
        aria-hidden
        className={cn(
          "hidden gap-4 border-b px-4 py-2 text-xs font-medium text-muted-foreground @2xl:grid",
          COLS,
          showOwner ? COLS_LG_OWNER : COLS_LG
        )}
      >
        <span />
        <span>{t.list.name}</span>
        <span className="@max-5xl:hidden">{t.list.folder}</span>
        <span>{t.list.images}</span>
        {showOwner && <span className="@max-5xl:hidden">{t.list.owner}</span>}
        <span>{t.list.createdAt}</span>
      </div>
      <ul aria-label={label} className="divide-y">
        {children}
      </ul>
    </div>
  )
}
