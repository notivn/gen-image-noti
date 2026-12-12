// Pure helpers of the batch page live progress (no React, no DOM): when to poll, how long to wait, how to merge a
// GET /api/batches/[id]/status payload into the server-rendered items, counters for the progress bar, and URLs.
import type {
  BatchDetail,
  BatchItemView,
  BatchStatusItem,
  BatchStatusPayload,
} from "@/server/services/library"
import type { BatchStatus, ItemStatus } from "@/server/db/enums"
import { needsEditToRetry, WAITING_ACCOUNT_CODE } from "@/lib/schemas/library"

export const POLL_INTERVAL_MS = 2000
export const POLL_MAX_BACKOFF_MS = 15_000

const TERMINAL_BATCH: ReadonlySet<string> = new Set([
  "done",
  "partial",
  "failed",
  "cancelled",
])

export function isTerminalBatch(status: BatchStatus | string): boolean {
  return TERMINAL_BATCH.has(status)
}

/** Poll only while the batch can still change and the tab is visible. */
export function shouldPoll(
  status: BatchStatus | string,
  hidden: boolean
): boolean {
  return !hidden && !isTerminalBatch(status)
}

/** 2 s normally; after consecutive failures back off (4, 8, 15 s...). */
export function nextPollDelay(failures: number): number {
  if (failures <= 0) return POLL_INTERVAL_MS
  return Math.min(POLL_MAX_BACKOFF_MS, POLL_INTERVAL_MS * 2 ** failures)
}

/** The status payload the server-rendered detail corresponds to (initial state of the poller). */
export function statusFromDetail(d: BatchDetail): BatchStatusPayload {
  return {
    id: d.id,
    status: d.status,
    count: d.count,
    doneCount: d.doneCount,
    failedCount: d.failedCount,
    finishedAt: d.finishedAt,
    items: d.items.map((i) => ({
      id: i.id,
      idx: i.idx,
      status: i.status,
      provider: i.provider,
      errorCode: i.errorCode,
      errorMessage: i.errorMessage,
      waitingReason: i.waitingReason,
      aspect: i.aspect,
      thumbAssetId: i.thumbAssetId,
      outputAssetId: i.outputAssetId,
      ...(i.width ? { width: i.width } : {}),
      ...(i.height ? { height: i.height } : {}),
    })),
  }
}

function emptyView(s: BatchStatusItem): BatchItemView {
  return {
    ...s,
    aspect: s.aspect ?? null,
    width: s.width ?? null,
    height: s.height ?? null,
    downloadName: null,
    hasLogo: false,
    currentVersion: "plain",
    versions: [],
  }
}

/**
 * Items to render: membership + live fields from the poll payload, version facts from the server detail. When the
 * output changed since the page was rendered (just finished), the stale version list is dropped until the refresh.
 */
export function mergeItems(
  detailItems: BatchItemView[],
  live: BatchStatusPayload
): BatchItemView[] {
  const byId = new Map(detailItems.map((i) => [i.id, i]))
  return [...live.items]
    .sort((a, b) => a.idx - b.idx)
    .map((s) => {
      const base = byId.get(s.id)
      if (!base) return emptyView(s)
      const sameOutput = base.outputAssetId === s.outputAssetId
      return {
        ...base,
        status: s.status,
        provider: s.provider,
        errorCode: s.errorCode ?? null,
        errorMessage: s.errorMessage,
        waitingReason: s.waitingReason,
        // "Sửa và tạo lại" may change the ratio of an image in place
        aspect: s.aspect !== undefined ? s.aspect : base.aspect,
        thumbAssetId: s.thumbAssetId,
        outputAssetId: s.outputAssetId,
        width: s.width ?? base.width,
        height: s.height ?? base.height,
        ...(sameOutput
          ? {}
          : {
              downloadName: null,
              versions: [],
              hasLogo: false,
              currentVersion: "plain",
            }),
      }
    })
}

/** Ids of items that are done in `next` but were not in `prev`. */
export function newlyDone(
  prev: BatchStatusPayload,
  next: BatchStatusPayload
): string[] {
  const before = new Map(prev.items.map((i) => [i.id, i.status]))
  return next.items
    .filter((i) => i.status === "done" && before.get(i.id) !== "done")
    .map((i) => i.id)
}

export interface ItemCounts {
  total: number
  done: number
  failed: number
  /** generating + processing */
  active: number
  generating: number
  processing: number
  /** queued (incl. waiting for an account) */
  queued: number
  waiting: number
  cancelled: number
  /** done + failed + cancelled */
  finished: number
  /** 0..100 */
  percent: number
}

/** Waiting for a free AI account (decided on the code; older payloads only had the reason). */
export function isWaitingItem(i: {
  status: ItemStatus | string
  errorCode?: string | null
  waitingReason?: string | null
}): boolean {
  return (
    i.status === "queued" &&
    (i.errorCode === WAITING_ACCOUNT_CODE || !!i.waitingReason)
  )
}

/** A failed item whose request was refused (content policy, no image...): offer "edit and recreate", not retry. */
export function isEditToRetryItem(i: {
  status: ItemStatus | string
  errorCode?: string | null
}): boolean {
  return i.status === "failed" && needsEditToRetry(i.errorCode)
}

export function countItems(
  items: {
    status: ItemStatus | string
    errorCode?: string | null
    waitingReason?: string | null
  }[]
): ItemCounts {
  const c: ItemCounts = {
    total: items.length,
    done: 0,
    failed: 0,
    active: 0,
    generating: 0,
    processing: 0,
    queued: 0,
    waiting: 0,
    cancelled: 0,
    finished: 0,
    percent: 0,
  }
  for (const i of items) {
    if (i.status === "done") c.done++
    else if (i.status === "failed") c.failed++
    else if (i.status === "cancelled") c.cancelled++
    else if (i.status === "generating" || i.status === "processing") {
      c.active++
      if (i.status === "generating") c.generating++
      else c.processing++
    } else {
      c.queued++
      if (isWaitingItem(i)) c.waiting++
    }
  }
  c.finished = c.done + c.failed + c.cancelled
  c.percent = c.total === 0 ? 0 : Math.round((c.finished / c.total) * 100)
  return c
}

// ---------------------------------------------------------------------------------------------------------------
// URLs
// ---------------------------------------------------------------------------------------------------------------

export function mediaSrc(assetId: string): string {
  return `/api/media/${assetId}`
}

export function mediaDownloadUrl(assetId: string): string {
  return `/api/media/${assetId}?download=1`
}

export function statusUrl(batchId: string): string {
  return `/api/batches/${batchId}/status`
}

/** Zip of the given items (empty = every finished image of the batch). */
export function zipUrl(batchId: string, itemIds: string[] = []): string {
  const base = `/api/batches/${batchId}/download`
  return itemIds.length > 0 ? `${base}?items=${itemIds.join(",")}` : base
}

/**
 * "Tạo lại với cài đặt này" / "Sửa mô tả và tạo lại": Studio pre-filled from a batch (UI-fix contract): Studio loads
 * the batch server-side (same visibility rules as the library) and restores every setting, the input photo and the
 * mask. `count` is kept when known (e.g. only the failed images).
 */
export function studioPrefillHref(b: { id: string; count?: number }): string {
  const p = new URLSearchParams()
  p.set("from", b.id)
  if (b.count && b.count > 0) p.set("count", String(Math.round(b.count)))
  return `/studio?${p.toString()}`
}

/** Ratios of a batch's images, the batch's first ("3:4" or "3:4, 1:1" after "Tạo tiếp" with another ratio). */
export function batchAspects(
  batchAspect: string,
  items: readonly { aspect?: string | null }[]
): string {
  const seen = new Set([batchAspect])
  for (const i of items) if (i.aspect) seen.add(i.aspect)
  return [...seen].join(", ")
}
