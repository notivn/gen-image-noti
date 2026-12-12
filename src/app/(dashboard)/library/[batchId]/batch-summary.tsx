"use client"
// Batch summary card: counters (+ a progress bar only while running, "you can leave" hint, or why the progress
// stopped updating) and the batch details: facts (absolute creation time in APP_TIMEZONE), folder + tags (with
// "Sửa thông tin lô" for managers), note / scene text, the input images (each opens the shared lightbox) and the
// final prompt sent to the AI (collapsed).
// Same look as the Tạo ảnh "Xuất ảnh" inspector: a header strip ("Tiến độ"), then the details section.
// Phones/tablets: the card sits above the grid and the details are collapsible (a row like "Tùy chọn nâng cao" with a
// one-line summary). lg+: it is the sticky right column next to the grid and the details are always shown.
import * as React from "react"
import { ArrowDown01Icon, PencilEdit02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import {
  BatchFolderLabel,
  BatchTagChips,
} from "@/components/library/batch-meta"
import {
  batchAspects,
  mediaSrc,
  type ItemCounts,
} from "@/components/library/batch-poll"
import type { BatchStatusLost } from "@/components/library/use-batch-status"
import { ZoomableImage } from "@/components/media"
import { Button } from "@/components/ui/button"
import { PanelHeader } from "@/components/app/panel"
import { Card } from "@/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Progress } from "@/components/ui/progress"
import { formatDate, formatTime } from "@/lib/format"
import { numberRanges } from "@/lib/number-ranges"
import { library as t } from "@/lib/i18n/vi/library"

import type { BatchDetail, BatchItemView } from "./types"

function Fact({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-[13px] leading-5 text-muted-foreground">{label}</dt>
      <dd className="text-sm leading-5 font-medium break-words">{children}</dd>
    </div>
  )
}

function InputThumb({ assetId, label }: { assetId: string; label: string }) {
  return (
    <figure className="flex w-24 flex-col gap-1">
      <ZoomableImage
        images={[{ src: mediaSrc(assetId), alt: label }]}
        className="aspect-square w-24 overflow-hidden rounded-xl border bg-muted"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- auth-gated media route */}
        <img
          src={mediaSrc(assetId)}
          alt={label}
          loading="lazy"
          className="size-full object-cover"
        />
      </ZoomableImage>
      {/* 2 lines: "Sản phẩm 2 · túi xách da" does not fit one line of 96px */}
      <figcaption className="line-clamp-2 text-xs break-words text-muted-foreground">
        {label}
      </figcaption>
    </figure>
  )
}

/** The final prompt of the first item that has one, collapsed (long English text). */
function FinalPrompt({ items }: { items: BatchItemView[] }) {
  const [open, setOpen] = React.useState(false)
  const first = items.find((i) => i.promptFinal)
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[13px] leading-5 text-muted-foreground">
        {first ? t.batch.promptOf(first.idx + 1) : t.batch.promptFinal}
      </p>
      {first ? (
        <Collapsible open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="self-start pointer-coarse:h-10"
            >
              {open ? t.batch.promptHide : t.batch.promptShow}
              <HugeiconsIcon
                icon={ArrowDown01Icon}
                strokeWidth={2}
                data-icon="inline-end"
                className={cn(
                  "transition-transform motion-reduce:transition-none",
                  open && "rotate-180"
                )}
                aria-hidden
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <pre
              lang="en"
              className="mt-2 max-h-72 overflow-auto rounded-xl bg-muted p-3 font-mono text-xs leading-5 break-words whitespace-pre-wrap"
            >
              {first.promptFinal}
            </pre>
          </CollapsibleContent>
        </Collapsible>
      ) : (
        <p className="text-sm text-muted-foreground">{t.batch.promptNone}</p>
      )}
    </div>
  )
}

export function BatchSummary({
  batch,
  items,
  counts,
  running,
  stale,
  lost,
  isOwner,
  timeZone,
  onEditInfo,
  className,
}: {
  batch: BatchDetail
  /** live items (merged with the poll) */
  items: BatchItemView[]
  counts: ItemCounts
  running: boolean
  stale: boolean
  /** polling stopped for good (signed out / batch gone) */
  lost: BatchStatusLost | null
  isOwner: boolean
  timeZone: string
  /** opens "Sửa thông tin lô" (owner / admin only) */
  onEditInfo?: () => void
  className?: string
}) {
  const [open, setOpen] = React.useState(false)
  const detailsId = React.useId()
  const chips = [
    counts.done > 0 && {
      key: "done",
      text: t.batch.countsDone(counts.done),
      cls: "text-success-strong",
    },
    counts.failed > 0 && {
      key: "failed",
      text: t.batch.countsFailed(counts.failed),
      cls: "text-destructive-strong",
    },
    // same words as the tiles: "đang tạo" (AI) and "đang xử lý" (watermark / EXIF / JPG)
    counts.generating > 0 && {
      key: "generating",
      text: t.batch.countsGenerating(counts.generating),
      cls: "text-info-strong",
    },
    counts.processing > 0 && {
      key: "processing",
      text: t.batch.countsProcessing(counts.processing),
      cls: "text-info-strong",
    },
    counts.queued > 0 && {
      key: "queued",
      text: t.batch.countsQueued(counts.queued),
      cls: "",
    },
    counts.cancelled > 0 && {
      key: "cancelled",
      text: t.batch.countsCancelled(counts.cancelled),
      cls: "",
    },
  ].filter(Boolean) as { key: string; text: string; cls: string }[]
  const inputs = [
    batch.sourceAssetId && { id: batch.sourceAssetId, label: t.batch.source },
    ...(batch.products.length > 0
      ? batch.products.map((p, i) => ({
          id: p.assetId,
          label: t.batch.productN(
            batch.products.length > 1 ? i + 1 : null,
            p.label
          ),
        }))
      : [
          batch.productAssetId && {
            id: batch.productAssetId,
            label: t.batch.product,
          },
        ]),
    batch.characterAssetId && {
      id: batch.characterAssetId,
      label: batch.characterName ?? t.batch.character,
    },
    batch.backgroundAssetId && {
      id: batch.backgroundAssetId,
      label: batch.backgroundName ?? t.batch.background,
    },
  ].filter(Boolean) as { id: string; label: string }[]

  return (
    <Card className={cn("min-w-0 gap-0 p-0", className)}>
      <PanelHeader
        title={t.batch.progressTitle}
        hint={t.batch.progress(counts.finished, counts.total)}
        aside={
          running && (
            <span className="text-sm font-semibold text-muted-foreground tabular-nums">
              {counts.percent}%
            </span>
          )
        }
      />
      <div className="flex flex-col gap-3 p-4 lg:p-5">
        {/* a finished batch already says "Hoàn tất" in the header: no full-width 100% bar, only the counters */}
        {running && (
          <Progress
            value={counts.percent}
            aria-label={t.batch.progressLabel}
            className="h-2"
          />
        )}
        {chips.length > 0 && (
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] leading-5 text-muted-foreground tabular-nums">
            {chips.map((c) => (
              <span key={c.key} className={c.cls}>
                {c.text}
              </span>
            ))}
          </p>
        )}
        {lost ? (
          <div
            role="status"
            className="flex flex-col gap-2 rounded-xl bg-warning/10 p-3 text-[13px] leading-5 text-warning-strong sm:flex-row sm:items-center sm:justify-between"
          >
            <p>
              {lost === "signedOut" ? t.batch.pollSignedOut : t.batch.pollGone}
            </p>
            <Button
              variant="outline"
              size="sm"
              className="shrink-0 self-start bg-card sm:self-auto pointer-coarse:h-10"
              onClick={() => window.location.reload()}
            >
              {t.batch.reload}
            </Button>
          </div>
        ) : (
          running && (
            <p
              className="text-[13px] leading-5 text-muted-foreground"
              aria-live="polite"
            >
              {stale ? t.batch.pollError : t.batch.runningHint}
            </p>
          )
        )}
        {!batch.canManage && (
          <p className="text-[13px] leading-5 text-muted-foreground">
            {t.batch.viewOnly}
          </p>
        )}
      </div>
      <div className="border-t">
        {/* phones / tablets: a toggle; lg+: a plain heading, the details are always shown */}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset lg:hidden"
        >
          <span className="min-w-0">
            <span className="block text-sm font-semibold">
              {t.batch.details}
            </span>
            <span className="block truncate text-[13px] text-muted-foreground">
              {t.batch.detailsSummary(
                t.modes[batch.mode],
                batchAspects(batch.aspect, items),
                t.providers[batch.providerPref]
              )}
            </span>
          </span>
          <HugeiconsIcon
            icon={ArrowDown01Icon}
            strokeWidth={2}
            className={cn(
              "size-5 shrink-0 transition-transform motion-reduce:transition-none",
              open && "rotate-180"
            )}
            aria-hidden
          />
        </button>
        <h2 className="px-5 pt-4 text-sm font-semibold max-lg:hidden">
          {t.batch.details}
        </h2>
        <div
          id={detailsId}
          className={cn(
            "flex-col gap-4 px-4 pb-4 lg:px-5 lg:pt-3 lg:pb-5",
            open ? "flex" : "hidden lg:flex"
          )}
        >
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4 lg:grid-cols-2">
            <Fact label={t.batch.createdAt}>
              <time dateTime={batch.createdAt} className="tabular-nums">
                {`${formatDate(batch.createdAt, timeZone)} ${formatTime(batch.createdAt, timeZone)}`}
              </time>
            </Fact>
            <Fact label={t.batch.mode}>{t.modes[batch.mode]}</Fact>
            <Fact label={t.batch.aspect}>
              {batchAspects(batch.aspect, items)}
            </Fact>
            <Fact label={t.batch.provider}>
              {t.providers[batch.providerPref]}
            </Fact>
            {!isOwner && batch.ownerName && (
              <Fact label={t.batch.owner}>{batch.ownerName}</Fact>
            )}
            {batch.logoPresetName && (
              <Fact label={t.batch.logo}>{batch.logoPresetName}</Fact>
            )}
          </dl>
          <div className="flex flex-col gap-3">
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              <Fact label={t.batch.folder}>
                {batch.folderName ? (
                  <BatchFolderLabel
                    name={batch.folderName}
                    className="text-sm font-medium text-foreground"
                  />
                ) : (
                  <span className="font-normal text-muted-foreground">
                    {t.list.noFolder}
                  </span>
                )}
              </Fact>
              <Fact label={t.batch.tags}>
                {batch.tags.length > 0 ? (
                  <BatchTagChips
                    tags={batch.tags}
                    max={10}
                    className="pt-0.5"
                  />
                ) : (
                  <span className="font-normal text-muted-foreground">
                    {t.batch.noTags}
                  </span>
                )}
              </Fact>
            </dl>
            {onEditInfo && (
              <Button
                variant="outline"
                size="sm"
                className="self-start pointer-coarse:h-10"
                onClick={onEditInfo}
              >
                <HugeiconsIcon
                  icon={PencilEdit02Icon}
                  strokeWidth={2}
                  data-icon="inline-start"
                  aria-hidden
                />
                {t.edit.action}
              </Button>
            )}
          </div>
          {(batch.userNote || batch.sceneText) && (
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              {batch.userNote && (
                <Fact label={t.batch.note}>
                  <span className="font-normal whitespace-pre-line">
                    {batch.userNote}
                  </span>
                </Fact>
              )}
              {batch.sceneText && (
                <Fact label={t.batch.scene}>
                  <span className="font-normal whitespace-pre-line">
                    {batch.sceneText}
                  </span>
                </Fact>
              )}
            </dl>
          )}
          {batch.extraPrompts.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-[13px] leading-5 text-muted-foreground">
                {t.extend.extraTitle}
              </p>
              <ul className="flex flex-col gap-2">
                {batch.extraPrompts.map((p) => (
                  <li
                    key={p.numbers.join(",")}
                    className="flex flex-col gap-0.5 rounded-xl bg-muted/60 px-3 py-2 text-sm leading-5"
                  >
                    <span className="text-[13px] font-medium text-muted-foreground tabular-nums">
                      {t.extend.extraImages(numberRanges(p.numbers))}
                      {" · "}
                      {p.templateName ?? t.extend.extraNoTemplate}
                    </span>
                    {(p.scene || p.note) && (
                      <span className="whitespace-pre-line">
                        {p.scene || p.note}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {inputs.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-[13px] leading-5 text-muted-foreground">
                {t.batch.inputs}
              </p>
              <div className="flex flex-wrap gap-3">
                {inputs.map((i, n) => (
                  // the same photo may be two products (one outfit photo, two painted areas)
                  <InputThumb
                    key={`${i.id}-${n}`}
                    assetId={i.id}
                    label={i.label}
                  />
                ))}
              </div>
            </div>
          )}
          <FinalPrompt items={items} />
        </div>
      </div>
    </Card>
  )
}
