"use client"
// "Lưới / Danh sách" of /library, in the header strip of the "Lô ảnh" panel. The view lives in the URL (?view=list)
// with the other filters; the choice shows at once (optimistic) while the page re-renders.
import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import { GridViewIcon, ListViewIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { SegmentedControl } from "@/components/app"
import { library as t } from "@/lib/i18n/vi/library"
import {
  libraryFiltersQuery,
  type LibraryFilters,
  type LibraryView,
} from "@/lib/schemas/library"

export function LibraryViewToggle({ filters }: { filters: LibraryFilters }) {
  const router = useRouter()
  const pathname = usePathname()
  const [, startTransition] = React.useTransition()
  const [view, setView] = React.useOptimistic(filters.view)
  return (
    <SegmentedControl<LibraryView>
      ariaLabel={t.filters.view}
      value={view}
      onValueChange={(next) =>
        startTransition(() => {
          setView(next)
          router.replace(
            `${pathname}${libraryFiltersQuery({ ...filters, view: next })}`,
            { scroll: false }
          )
        })
      }
      options={(["grid", "list"] as const).map((v) => ({
        value: v,
        ariaLabel: t.filters.views[v],
        label: (
          <span className="inline-flex items-center gap-1.5">
            <HugeiconsIcon
              icon={v === "grid" ? GridViewIcon : ListViewIcon}
              strokeWidth={2}
              className="size-4"
              aria-hidden
            />
            <span className="max-md:sr-only">{t.filters.views[v]}</span>
          </span>
        ),
      }))}
      className="shrink-0"
    />
  )
}
