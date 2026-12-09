"use client"
// The batches of /library as cards ("Lưới") or rows ("Danh sách"): first page rendered on the server, "Xem thêm"
// appends the next keyset page through a server action (filters travel with it). Re-mounted (key) whenever the
// filters change (not the view: switching Lưới / Danh sách keeps the pages loaded so far); a refresh with the same
// filters (e.g. after "Thử lại" on a card) updates the cards in place and keeps the pages loaded so far.
import * as React from "react"
import { toast } from "sonner"

import { BatchCard, BatchGrid } from "@/components/library/batch-card"
import type { RetryFailedAction } from "@/components/library/batch-card-retry"
import { BatchRow, BatchRowList } from "@/components/library/batch-row"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { ActionResult } from "@/lib/action-result"
import { library as t } from "@/lib/i18n/vi/library"
import type { LibraryFilters, LibraryView } from "@/lib/schemas/library"
import type {
  BatchCard as BatchCardData,
  BatchPage,
} from "@/server/services/library"

export function BatchList({
  initial,
  filters,
  showOwner,
  loadMore,
  retryFailed,
  view,
  timeZone,
}: {
  initial: BatchPage
  filters: LibraryFilters
  showOwner: boolean
  loadMore: (input: unknown) => Promise<ActionResult<BatchPage>>
  retryFailed?: RetryFailedAction
  view: LibraryView
  /** APP_TIMEZONE for the absolute creation times */
  timeZone: string
}) {
  const [items, setItems] = React.useState<BatchCardData[]>(initial.items)
  const [cursor, setCursor] = React.useState(initial.nextCursor)
  const [source, setSource] = React.useState(initial)
  if (source !== initial) {
    // fresh first page from the server: update those cards, add new batches on top, keep "Xem thêm" pages
    setSource(initial)
    setItems((prev) => {
      const fresh = new Map(initial.items.map((b) => [b.id, b]))
      const seen = new Set(prev.map((b) => b.id))
      return [
        ...initial.items.filter((b) => !seen.has(b.id)),
        ...prev.map((b) => fresh.get(b.id) ?? b),
      ]
    })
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

  return (
    <div className="flex flex-col gap-5">
      {view === "list" ? (
        <BatchRowList label={t.listLabel} showOwner={showOwner}>
          {items.map((b) => (
            <li key={b.id}>
              <BatchRow batch={b} showOwner={showOwner} timeZone={timeZone} />
            </li>
          ))}
        </BatchRowList>
      ) : (
        <BatchGrid label={t.listLabel}>
          {items.map((b) => (
            <li key={b.id}>
              <BatchCard
                batch={b}
                showOwner={showOwner}
                retryFailed={retryFailed}
                timeZone={timeZone}
              />
            </li>
          ))}
        </BatchGrid>
      )}
      {cursor && (
        <div className="flex justify-center">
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
  )
}
