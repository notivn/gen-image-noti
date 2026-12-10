"use client"
// The batches of /library as cards ("Lưới") or rows ("Danh sách"): first page rendered on the server, "Xem thêm"
// appends the next keyset page through a server action (filters travel with it). Re-mounted (key) whenever the
// filters change (not the view: switching Lưới / Danh sách keeps the pages loaded so far); a refresh with the same
// filters (e.g. after "Thử lại" on a card) updates the cards in place and keeps the pages loaded so far.
// Multi-select (same pattern as the images of a batch): "Chọn lô" (or the hover circle on desktop) enters selection
// mode, a tap on a card / row toggles it (the card is inert meanwhile, so it does not open), a sticky bar offers
// "Chọn tất cả" and "Xoá" (confirm by typing DELETE, all-or-nothing on the server). Only batches the viewer may
// manage are selectable; the others are dimmed. A filter change re-mounts the list, which clears the selection.
import * as React from "react"
import { useRouter } from "next/navigation"
import {
  Cancel01Icon,
  CheckListIcon,
  Delete02Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/app"
import { BatchCard, BatchGrid } from "@/components/library/batch-card"
import type { RetryFailedAction } from "@/components/library/batch-card-retry"
import { BatchRow, BatchRowList } from "@/components/library/batch-row"
import {
  manageableIds,
  selectionSummary,
  toggleId,
} from "@/components/library/batch-selection"
import { SelectionBarButton } from "@/components/library/selection-bar-button"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { ActionResult } from "@/lib/action-result"
import { batchTitle } from "@/lib/batch-title"
import { common } from "@/lib/i18n/vi/common"
import { library as t } from "@/lib/i18n/vi/library"
import {
  BULK_DELETE_BATCHES_MAX,
  type LibraryFilters,
  type LibraryView,
} from "@/lib/schemas/library"
import type {
  BatchCard as BatchCardData,
  BatchPage,
} from "@/server/services/library"

import { ResultsToolbar } from "./results-toolbar"

const ts = t.batchSelection

interface PendingDelete {
  ids: string[]
  images: number
  running: number
}

export function BatchList({
  initial,
  filters,
  showOwner,
  loadMore,
  retryFailed,
  deleteBatches,
  view,
  viewToggle,
  timeZone,
}: {
  initial: BatchPage
  filters: LibraryFilters
  showOwner: boolean
  loadMore: (input: unknown) => Promise<ActionResult<BatchPage>>
  retryFailed?: RetryFailedAction
  /** bulk delete of the selected batches (deleteBatchesAction) */
  deleteBatches: (input: unknown) => Promise<ActionResult<{ deleted: number }>>
  view: LibraryView
  /** "Lưới / Danh sách" control shown in the panel header */
  viewToggle?: React.ReactNode
  /** APP_TIMEZONE for the absolute creation times */
  timeZone: string
}) {
  const router = useRouter()
  const [items, setItems] = React.useState<BatchCardData[]>(initial.items)
  const [cursor, setCursor] = React.useState(initial.nextCursor)
  const [source, setSource] = React.useState(initial)
  // after a bulk delete the next server page replaces the list (pages shift: merging would misplace batches)
  const [replaceNext, setReplaceNext] = React.useState(false)
  if (source !== initial) {
    setSource(initial)
    if (replaceNext) {
      setReplaceNext(false)
      setItems(initial.items)
      setCursor(initial.nextCursor)
    } else {
      // fresh first page from the server: update those cards, add new batches on top, keep "Xem thêm" pages
      setItems((prev) => {
        const fresh = new Map(initial.items.map((b) => [b.id, b]))
        const seen = new Set(prev.map((b) => b.id))
        return [
          ...initial.items.filter((b) => !seen.has(b.id)),
          ...prev.map((b) => fresh.get(b.id) ?? b),
        ]
      })
    }
  }
  const [pending, startTransition] = React.useTransition()

  const more = () => {
    if (!cursor) return
    startTransition(async () => {
      const res = await loadMore({ filters, cursor })
      if (!res.ok) {
        toast.error(res.error || t.loadMoreFailed)
        return
      }
      setItems((prev) => {
        const seen = new Set(prev.map((b) => b.id))
        return [...prev, ...res.data.items.filter((b) => !seen.has(b.id))]
      })
      setCursor(res.data.nextCursor)
    })
  }

  // ---- selection ----
  const [selecting, setSelecting] = React.useState(false)
  const [selected, setSelected] = React.useState<Set<string>>(new Set())
  const [toDelete, setToDelete] = React.useState<PendingDelete | null>(null)
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const selectable = manageableIds(items)
  const summary = selectionSummary(items, selected)
  const allSelected =
    selectable.length > 0 && summary.ids.length === selectable.length

  const startSelect = (id?: string) => {
    setSelecting(true)
    setSelected(new Set(id ? [id] : []))
  }
  const endSelect = React.useCallback(() => {
    setSelecting(false)
    setSelected(new Set())
  }, [])
  React.useEffect(() => {
    if (!selecting || confirmOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") endSelect()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [selecting, confirmOpen, endSelect])

  const askDelete = () => {
    if (summary.ids.length === 0) return
    if (summary.ids.length > BULK_DELETE_BATCHES_MAX) {
      toast.error(t.validation.batchIdsMax(BULK_DELETE_BATCHES_MAX))
      return
    }
    setToDelete(summary)
    setConfirmOpen(true)
  }

  const confirmDelete = async () => {
    if (!toDelete) return false
    try {
      const res = await deleteBatches({ batchIds: toDelete.ids })
      if (!res.ok) {
        toast.error(res.error)
        return false
      }
      toast.success(res.message ?? t.toast.batchesDeleted(res.data.deleted))
      const gone = new Set(toDelete.ids)
      setItems((prev) => prev.filter((b) => !gone.has(b.id)))
      setReplaceNext(true)
      endSelect()
      router.refresh()
      return true
    } catch {
      toast.error(common.networkError)
      return false
    }
  }

  const layer = (b: BatchCardData, kind: "card" | "row") => (
    <SelectLayer
      batch={b}
      kind={kind}
      selecting={selecting}
      selected={selected.has(b.id)}
      onToggle={() => setSelected((s) => toggleId(s, b.id))}
      onStart={() => startSelect(b.id)}
    />
  )

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {/* toolbar strip: the count, Lưới / Danh sách and "Chọn lô" */}
      <ResultsToolbar
        title={t.panel.title}
        hint={t.panel.shown(items.length, !!cursor)}
      >
        {viewToggle}
        {selectable.length > 0 &&
          (selecting ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={endSelect}
              className="h-10 md:h-9"
            >
              {ts.done}
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => startSelect()}
              className="h-10 md:h-9"
            >
              <HugeiconsIcon
                icon={CheckListIcon}
                strokeWidth={2}
                data-icon="inline-start"
                aria-hidden
              />
              <span className="max-sm:sr-only">{ts.start}</span>
            </Button>
          ))}
      </ResultsToolbar>
      {/* the rows run edge to edge (their own divider lines), the tiles sit in a padded area */}
      <div
        className={cn(
          "flex flex-1 flex-col",
          view === "list"
            ? "max-md:-mx-4 max-md:border-y"
            : "gap-4 md:p-4 lg:p-5"
        )}
      >
        {view === "list" ? (
          <BatchRowList label={t.listLabel} showOwner={showOwner} flush>
            {items.map((b) => (
              <li key={b.id} className="group/li relative" data-batch-id={b.id}>
                <div inert={selecting}>
                  <BatchRow
                    batch={b}
                    showOwner={showOwner}
                    timeZone={timeZone}
                  />
                </div>
                {layer(b, "row")}
              </li>
            ))}
          </BatchRowList>
        ) : (
          <BatchGrid label={t.listLabel}>
            {items.map((b) => (
              <li key={b.id} className="group/li relative" data-batch-id={b.id}>
                <div inert={selecting} className="h-full">
                  <BatchCard
                    batch={b}
                    showOwner={showOwner}
                    retryFailed={retryFailed}
                    timeZone={timeZone}
                  />
                </div>
                {layer(b, "card")}
              </li>
            ))}
          </BatchGrid>
        )}
        {cursor && (
          <div
            className={cn(
              "flex justify-center",
              view === "list" ? "border-t p-4 lg:p-5" : "pt-2"
            )}
          >
            <Button
              variant="outline"
              size="lg"
              className="w-full sm:w-auto"
              onClick={more}
              disabled={pending}
            >
              {pending && <Spinner aria-hidden />}
              {pending ? t.loadingMore : t.loadMore}
            </Button>
          </div>
        )}
      </div>

      {selecting && (
        <div
          role="toolbar"
          aria-label={ts.label}
          className="glass-strong sticky bottom-[calc(var(--app-bottom-offset,0px)+0.5rem)] z-30 mt-4 flex flex-col gap-2 rounded-2xl p-2 shadow-lg ring-1 ring-foreground/10 sm:flex-row sm:items-center sm:justify-between sm:p-3 md:mx-4 md:mb-4 lg:mx-5"
        >
          <div className="flex items-center justify-between gap-2 px-2 sm:justify-start">
            <p className="text-sm font-medium tabular-nums" aria-live="polite">
              {summary.ids.length > 0 ? ts.count(summary.ids.length) : ts.none}
            </p>
            <Button
              variant="link"
              size="sm"
              className="h-10 px-2 sm:h-8"
              onClick={() =>
                setSelected(allSelected ? new Set() : new Set(selectable))
              }
            >
              {allSelected ? ts.clear : ts.selectAll}
            </Button>
          </div>
          <div className="grid auto-cols-fr grid-flow-col gap-1 sm:flex sm:items-center sm:gap-2">
            <SelectionBarButton
              icon={Delete02Icon}
              label={ts.delete}
              destructive
              disabled={summary.ids.length === 0}
              onClick={askDelete}
            />
            <SelectionBarButton
              icon={Cancel01Icon}
              label={ts.done}
              onClick={endSelect}
            />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t.confirm.deleteBatchesTitle(toDelete?.ids.length ?? 1)}
        description={
          <>
            {t.confirm.deleteBatchesDescription(toDelete?.images ?? 0)}
            {toDelete && toDelete.running > 0 && (
              <> {t.confirm.deleteBatchesRunning(toDelete.running)}</>
            )}
          </>
        }
        confirmLabel={t.confirm.deleteBatchesConfirm(toDelete?.ids.length ?? 1)}
        destructive
        confirmText="DELETE"
        onConfirm={confirmDelete}
      />
    </div>
  )
}

/**
 * What sits over one card / row for the selection. Selecting: a full-size toggle button (manageable batches) or a dim
 * veil (someone else's batch). Not selecting, desktop: a hover circle that starts selecting with this batch.
 */
function SelectLayer({
  batch,
  kind,
  selecting,
  selected,
  onToggle,
  onStart,
}: {
  batch: BatchCardData
  kind: "card" | "row"
  selecting: boolean
  selected: boolean
  onToggle: () => void
  onStart: () => void
}) {
  const title = batchTitle(batch)
  // card: over the top-left of the thumbnails (p-2 flat tile); row: over the left half of the 56 px thumbnail (narrow
  // list: top aligned rows, @2xl+: vertically centred grid rows)
  const checkPos =
    kind === "card"
      ? "top-4 left-4"
      : "top-7 left-4 @2xl:top-1/2 @2xl:left-5 @2xl:-translate-y-1/2"
  const rounded = kind === "card" ? "rounded-2xl" : ""

  if (selecting && !batch.canManage)
    return (
      <div className={cn("absolute inset-0 z-20 bg-background/55", rounded)}>
        <span className="sr-only">{ts.notManageable(title)}</span>
      </div>
    )

  if (selecting)
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={selected}
        aria-label={ts.toggle(title)}
        className={cn(
          "absolute inset-0 z-20 cursor-pointer touch-manipulation transition-colors select-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
          rounded,
          kind === "row" && "ring-inset",
          selected
            ? "bg-brand-red/[0.05] ring-2 ring-brand-red/60"
            : "pointer-fine:hover:bg-foreground/[0.03]"
        )}
      >
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute flex size-6 items-center justify-center rounded-full border-2 shadow-sm",
            checkPos,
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
      </button>
    )

  if (!batch.canManage) return null
  // desktop shortcut (touch screens use "Chọn lô"): hover circle, like the images of a batch
  return (
    <button
      type="button"
      onClick={onStart}
      aria-label={ts.toggle(title)}
      className={cn(
        "absolute z-10 hidden size-8 rounded-full opacity-0 transition-opacity focus-visible:opacity-100 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none pointer-fine:block pointer-fine:group-hover/li:opacity-100",
        checkPos
      )}
    >
      <span className="mx-auto block size-6 rounded-full border-2 border-white/90 bg-black/25 shadow-sm" />
    </button>
  )
}
