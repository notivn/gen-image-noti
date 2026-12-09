"use client"
// Progress card of a batch (bar + counters + "you can leave" hint) with the collapsible batch details: facts, note /
// scene text and the input images (each opens the shared lightbox).
import * as React from "react"
import { ArrowDown01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { RelativeTime } from "@/components/app"
import { mediaSrc, type ItemCounts } from "@/components/library/batch-poll"
import { ZoomableImage } from "@/components/media"
import { Card, CardContent } from "@/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Progress } from "@/components/ui/progress"
import { library as t } from "@/lib/i18n/vi/library"

import type { BatchDetail } from "./types"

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
    <figure className="flex w-20 flex-col gap-1">
      <ZoomableImage
        images={[{ src: mediaSrc(assetId), alt: label }]}
        className="aspect-square w-20 overflow-hidden rounded-xl border bg-muted"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- auth-gated media route */}
        <img
          src={mediaSrc(assetId)}
          alt={label}
          loading="lazy"
          className="size-full object-cover"
        />
      </ZoomableImage>
      <figcaption className="truncate text-xs text-muted-foreground">
        {label}
      </figcaption>
    </figure>
  )
}

export function BatchSummary({
  batch,
  counts,
  running,
  stale,
  isOwner,
}: {
  batch: BatchDetail
  counts: ItemCounts
  running: boolean
  stale: boolean
  isOwner: boolean
}) {
  const [open, setOpen] = React.useState(false)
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
    counts.active > 0 && {
      key: "active",
      text: t.batch.countsActive(counts.active),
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
    batch.productAssetId && {
      id: batch.productAssetId,
      label: t.batch.product,
    },
    batch.characterAssetId && {
      id: batch.characterAssetId,
      label: batch.characterName ?? t.batch.character,
    },
  ].filter(Boolean) as { id: string; label: string }[]

  return (
    <Card className="gap-0 py-0">
      <CardContent className="flex flex-col gap-3 p-4 lg:p-5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-medium tabular-nums">
            {t.batch.progress(counts.finished, counts.total)}
          </p>
          <p className="text-sm text-muted-foreground tabular-nums">
            {counts.percent}%
          </p>
        </div>
        <Progress
          value={counts.percent}
          aria-label={t.batch.progressLabel}
          className={cn(
            "h-2",
            // finished without errors: success tone; otherwise the brand bar
            !running &&
              counts.failed === 0 &&
              counts.done > 0 &&
              "[&_[data-slot=progress-indicator]]:bg-success"
          )}
        />
        {chips.length > 0 && (
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] leading-5 text-muted-foreground tabular-nums">
            {chips.map((c) => (
              <span key={c.key} className={c.cls}>
                {c.text}
              </span>
            ))}
          </p>
        )}
        {running && (
          <p
            className="text-[13px] leading-5 text-muted-foreground"
            aria-live="polite"
          >
            {stale ? t.batch.pollError : t.batch.runningHint}
          </p>
        )}
        {!batch.canManage && (
          <p className="text-[13px] leading-5 text-muted-foreground">
            {t.batch.viewOnly}
          </p>
        )}
      </CardContent>
      <Collapsible open={open} onOpenChange={setOpen} className="border-t">
        <CollapsibleTrigger className="flex min-h-11 w-full items-center justify-between gap-2 px-4 text-sm font-medium outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset lg:px-5">
          {t.batch.details}
          <HugeiconsIcon
            icon={ArrowDown01Icon}
            strokeWidth={2}
            className={cn(
              "size-4 transition-transform motion-reduce:transition-none",
              open && "rotate-180"
            )}
            aria-hidden
          />
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-4 px-4 pb-4 lg:px-5 lg:pb-5">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <Fact label={t.batch.createdAt}>
              <RelativeTime value={batch.createdAt} />
            </Fact>
            <Fact label={t.batch.mode}>{t.modes[batch.mode]}</Fact>
            <Fact label={t.batch.aspect}>{batch.aspect}</Fact>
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
          {(batch.userNote || batch.sceneText) && (
            <dl className="grid gap-3 sm:grid-cols-2">
              {batch.userNote && (
                <Fact label={t.batch.note}>{batch.userNote}</Fact>
              )}
              {batch.sceneText && (
                <Fact label={t.batch.scene}>{batch.sceneText}</Fact>
              )}
            </dl>
          )}
          {inputs.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-[13px] leading-5 text-muted-foreground">
                {t.batch.inputs}
              </p>
              <div className="flex flex-wrap gap-3">
                {inputs.map((i) => (
                  <InputThumb key={i.id} assetId={i.id} label={i.label} />
                ))}
              </div>
            </div>
          )}
        </CollapsibleContent>
      </Collapsible>
    </Card>
  )
}
