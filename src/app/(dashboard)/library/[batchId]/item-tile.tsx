"use client"
// One image of a batch in the grid. States: queued / waiting for an AI account (neutral), generating / processing
// (skeleton + label), done (thumbnail -> lightbox, actions menu, selectable), failed (reason + "Thử lại" and "Sửa":
// both make THIS image again in place; "Sửa" first when the AI refused the request or returned no image, since the
// same prompt often fails again), cancelled.
// Touch: long-press a finished image to start selecting; desktop: hover checkbox.
import * as React from "react"
import {
  Alert02Icon,
  ArrowTurnBackwardIcon,
  Clock01Icon,
  Edit02Icon,
  Delete02Icon,
  Download04Icon,
  Layers01Icon,
  Link04Icon,
  MoreVerticalIcon,
  RefreshIcon,
  Share08Icon,
  Stamp01Icon,
  StopCircleIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import {
  isEditToRetryItem,
  isWaitingItem,
  mediaDownloadUrl,
  mediaSrc,
} from "@/components/library/batch-poll"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Spinner } from "@/components/ui/spinner"
import { library as t } from "@/lib/i18n/vi/library"
import { shareLinks as tShare } from "@/lib/i18n/vi/share-links"

import type { BatchItemView } from "./types"

export type TileAction =
  "share" | "shareLink" | "logo" | "removeLogo" | "versions" | "delete"

const LONG_PRESS_MS = 450
const MOVE_TOLERANCE_PX = 10

/** Long-press detection that does not fight scrolling (cancelled on move) and swallows the click that follows. */
function useLongPress(
  onLongPress: () => void,
  enabled: boolean,
  armed: boolean
) {
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const start = React.useRef<{ x: number; y: number } | null>(null)
  const fired = React.useRef(false)
  const clear = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    start.current = null
  }
  React.useEffect(() => clear, [])
  if (!enabled) return { handlers: {}, consumeClick: () => false }
  return {
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        // `armed` = not selecting yet; the hook stays mounted so it can still swallow the click after the long-press
        if (e.pointerType === "mouse" || !armed) return
        fired.current = false
        start.current = { x: e.clientX, y: e.clientY }
        timer.current = setTimeout(() => {
          fired.current = true
          navigator.vibrate?.(15)
          onLongPress()
        }, LONG_PRESS_MS)
      },
      onPointerMove: (e: React.PointerEvent) => {
        const s = start.current
        if (
          s &&
          Math.hypot(e.clientX - s.x, e.clientY - s.y) > MOVE_TOLERANCE_PX
        )
          clear()
      },
      onPointerUp: clear,
      onPointerCancel: clear,
      onContextMenu: (e: React.MouseEvent) => {
        // the long-press on touch screens would open the browser's image menu
        if (fired.current || timer.current) e.preventDefault()
      },
    },
    consumeClick: () => {
      if (!fired.current) return false
      fired.current = false
      return true
    },
  }
}

function StateBox({
  children,
  tone = "muted",
  pulse,
}: {
  children: React.ReactNode
  tone?: "muted" | "danger"
  pulse?: boolean
}) {
  return (
    <div
      className={cn(
        "flex size-full flex-col items-center justify-center gap-2 overflow-hidden px-3 pt-3 pb-8 text-center",
        tone === "danger"
          ? "bg-destructive/[0.06] text-destructive-strong"
          : "bg-muted text-muted-foreground",
        pulse && "animate-pulse motion-reduce:animate-none"
      )}
    >
      {children}
    </div>
  )
}

export function ItemTile({
  item,
  aspect,
  selecting,
  selected,
  canManage,
  canLogo,
  canShare,
  retrying,
  onOpen,
  onToggle,
  onStartSelect,
  onRetry,
  onEdit,
  onAction,
}: {
  item: BatchItemView
  /** CSS aspect-ratio of the batch ("4 / 5") */
  aspect: string
  selecting: boolean
  selected: boolean
  canManage: boolean
  canLogo: boolean
  canShare: boolean
  retrying: boolean
  onOpen: () => void
  onToggle: () => void
  onStartSelect: () => void
  onRetry: () => void
  /** "Sửa và tạo lại" this image in place (prompt dialog) */
  onEdit: () => void
  onAction: (action: TileAction) => void
}) {
  const n = item.idx + 1
  const done = item.status === "done" && !!item.outputAssetId
  const longPress = useLongPress(onStartSelect, done, !selecting)
  // a finished image without a thumbnail (old row, thumb purged) still shows: the full output is lazy-loaded
  const thumb = item.thumbAssetId ?? item.outputAssetId

  let body: React.ReactNode
  if (done && thumb) {
    body = (
      <button
        type="button"
        data-tile-open=""
        {...longPress.handlers}
        onClick={() => {
          if (longPress.consumeClick()) return
          if (selecting) onToggle()
          else onOpen()
        }}
        aria-label={selecting ? t.item.select(n) : t.item.open(n)}
        aria-pressed={selecting ? selected : undefined}
        className={cn(
          "group/tile relative block size-full touch-manipulation select-none [-webkit-touch-callout:none] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset",
          selecting ? "cursor-pointer" : "cursor-zoom-in"
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- auth-gated media route, already a 512 px WebP */}
        <img
          src={mediaSrc(thumb)}
          alt={t.batch.itemAlt(n)}
          loading="lazy"
          decoding="async"
          draggable={false}
          className={cn(
            "size-full object-cover transition-transform duration-200 motion-reduce:transition-none",
            selected && "scale-[0.92] rounded-xl"
          )}
        />
      </button>
    )
  } else if (item.status === "failed") {
    const edit = isEditToRetryItem(item)
    body = (
      <StateBox tone="danger">
        <HugeiconsIcon
          icon={Alert02Icon}
          strokeWidth={2}
          className="size-5"
          aria-hidden
        />
        <p className="text-[13px] leading-5 font-medium">{t.item.failed}</p>
        <p
          className={cn(
            "text-xs leading-4 text-pretty text-muted-foreground",
            // small tiles on phones: leave room for the action under the reason
            canManage ? "line-clamp-2 sm:line-clamp-3" : "line-clamp-4"
          )}
          title={item.errorMessage ?? undefined}
        >
          {item.errorMessage ?? t.item.failedFallback}
        </p>
        {canManage && (
          <div
            className={cn(
              "mt-1 flex flex-wrap justify-center gap-1.5",
              // refused / no image: editing is the likelier fix, so it comes first
              edit && "flex-row-reverse"
            )}
          >
            <Button
              size="sm"
              variant="outline"
              className="bg-card pointer-coarse:h-10"
              onClick={onRetry}
              disabled={retrying}
              aria-label={t.item.retryLabel(n)}
            >
              {retrying ? (
                <Spinner aria-hidden />
              ) : (
                <HugeiconsIcon
                  icon={RefreshIcon}
                  strokeWidth={2}
                  data-icon="inline-start"
                  aria-hidden
                />
              )}
              {t.item.retry}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="bg-card pointer-coarse:h-10"
              onClick={onEdit}
              disabled={retrying}
              aria-label={t.item.editLabel(n)}
            >
              <HugeiconsIcon
                icon={Edit02Icon}
                strokeWidth={2}
                data-icon="inline-start"
                aria-hidden
              />
              {t.item.edit}
            </Button>
          </div>
        )}
      </StateBox>
    )
  } else if (item.status === "cancelled") {
    body = (
      <StateBox>
        <HugeiconsIcon
          icon={StopCircleIcon}
          strokeWidth={1.75}
          className="size-6"
          aria-hidden
        />
        <p className="text-[13px] leading-5">{t.item.cancelled}</p>
      </StateBox>
    )
  } else if (item.status === "generating" || item.status === "processing") {
    body = (
      <StateBox pulse>
        <Spinner className="size-5" aria-hidden />
        <p className="text-[13px] leading-5 font-medium text-foreground/80">
          {item.status === "generating" ? t.item.generating : t.item.processing}
        </p>
      </StateBox>
    )
  } else {
    // queued (maybe waiting for a free AI account: neutral, not an error; decided on the code)
    const waiting = isWaitingItem(item)
    body = (
      <StateBox>
        <HugeiconsIcon
          icon={Clock01Icon}
          strokeWidth={1.75}
          className="size-6"
          aria-hidden
        />
        <p className="text-[13px] leading-5">
          {waiting ? t.item.waitingAccount : t.item.queued}
        </p>
        {waiting && item.waitingReason && (
          <p className="line-clamp-3 text-xs leading-4 text-pretty">
            {item.waitingReason}
          </p>
        )}
      </StateBox>
    )
  }

  return (
    <li
      className={cn(
        "group/li relative overflow-hidden rounded-2xl border bg-card",
        selected && "border-brand-red ring-2 ring-brand-red/60"
      )}
      style={{ aspectRatio: aspect }}
      data-status={item.status}
      data-item-id={item.id}
    >
      {body}
      {/* number + a small "has logo" mark in one pill (a separate badge used to cover a bottom-right logo) */}
      <span className="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-background/85 px-2 py-0.5 text-xs font-medium tabular-nums backdrop-blur">
        {n}
        {done && item.hasLogo && (
          <>
            <HugeiconsIcon
              icon={Stamp01Icon}
              strokeWidth={2}
              className="size-3.5 text-brand-ink"
              aria-hidden
            />
            <span className="sr-only">{t.item.withLogo}</span>
          </>
        )}
      </span>
      {done && selecting && (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-2 left-2 flex size-6 items-center justify-center rounded-full border-2 shadow-sm",
            selected
              ? "border-brand-red bg-brand-red text-white"
              : "border-white/90 bg-black/25"
          )}
        >
          {selected && (
            <HugeiconsIcon
              icon={Tick02Icon}
              strokeWidth={3}
              className="size-3.5"
              aria-hidden
            />
          )}
        </span>
      )}
      {done && !selecting && (
        <>
          <button
            type="button"
            onClick={onStartSelect}
            aria-label={t.item.select(n)}
            className="absolute top-1 left-1 hidden size-8 rounded-full opacity-0 transition-opacity focus-visible:opacity-100 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none pointer-fine:block pointer-fine:group-hover/li:opacity-100"
          >
            <span className="mx-auto block size-6 rounded-full border-2 border-white/90 bg-black/25 shadow-sm" />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t.item.actions(n)}
                className="absolute top-1.5 right-1.5 bg-background/80 backdrop-blur hover:bg-background pointer-coarse:size-10"
              >
                <HugeiconsIcon
                  icon={MoreVerticalIcon}
                  strokeWidth={2}
                  aria-hidden
                />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-52">
              <DropdownMenuItem asChild>
                <a href={mediaDownloadUrl(item.outputAssetId!)} download>
                  <HugeiconsIcon
                    icon={Download04Icon}
                    strokeWidth={2}
                    aria-hidden
                  />
                  {t.item.download}
                </a>
              </DropdownMenuItem>
              {canShare && (
                <DropdownMenuItem onSelect={() => onAction("share")}>
                  <HugeiconsIcon
                    icon={Share08Icon}
                    strokeWidth={2}
                    aria-hidden
                  />
                  {t.item.share}
                </DropdownMenuItem>
              )}
              {canManage && (
                <DropdownMenuItem onSelect={() => onAction("shareLink")}>
                  <HugeiconsIcon
                    icon={Link04Icon}
                    strokeWidth={2}
                    aria-hidden
                  />
                  {tShare.item.action}
                </DropdownMenuItem>
              )}
              {canManage && canLogo && (
                <DropdownMenuItem onSelect={() => onAction("logo")}>
                  <HugeiconsIcon
                    icon={Stamp01Icon}
                    strokeWidth={2}
                    aria-hidden
                  />
                  {item.hasLogo ? t.item.changeLogo : t.item.applyLogo}
                </DropdownMenuItem>
              )}
              {canManage && item.hasLogo && (
                <DropdownMenuItem onSelect={() => onAction("removeLogo")}>
                  <HugeiconsIcon
                    icon={ArrowTurnBackwardIcon}
                    strokeWidth={2}
                    aria-hidden
                  />
                  {t.item.removeLogo}
                </DropdownMenuItem>
              )}
              {canManage && item.versions.length > 1 && (
                <DropdownMenuItem onSelect={() => onAction("versions")}>
                  <HugeiconsIcon
                    icon={Layers01Icon}
                    strokeWidth={2}
                    aria-hidden
                  />
                  {t.item.versions(item.versions.length)}
                </DropdownMenuItem>
              )}
              {canManage && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => onAction("delete")}
                  >
                    <HugeiconsIcon
                      icon={Delete02Icon}
                      strokeWidth={2}
                      aria-hidden
                    />
                    {t.item.delete}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
    </li>
  )
}
