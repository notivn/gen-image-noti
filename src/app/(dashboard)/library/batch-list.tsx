"use client"
// The batch cards of /library: first page rendered on the server, "Xem thêm" appends the next keyset page through a
// server action (filters travel with it). Re-mounted (key) whenever the filters change.
import * as React from "react"
import { toast } from "sonner"

import { BatchCard, BatchGrid } from "@/components/library/batch-card"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { ActionResult } from "@/lib/action-result"
import { library as t } from "@/lib/i18n/vi/library"
import type { LibraryFilters } from "@/lib/schemas/library"
import type {
  BatchCard as BatchCardData,
  BatchPage,
} from "@/server/services/library"

export function BatchList({
  initial,
  filters,
  showOwner,
  loadMore,
}: {
  initial: BatchPage
  filters: LibraryFilters
  showOwner: boolean
  loadMore: (input: unknown) => Promise<ActionResult<BatchPage>>
}) {
  const [items, setItems] = React.useState<BatchCardData[]>(initial.items)
  const [cursor, setCursor] = React.useState(initial.nextCursor)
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
      <BatchGrid label={t.listLabel}>
        {items.map((b) => (
          <li key={b.id}>
            <BatchCard batch={b} showOwner={showOwner} />
          </li>
        ))}
      </BatchGrid>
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
