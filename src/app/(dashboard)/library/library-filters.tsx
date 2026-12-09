"use client"
// Filters of /library: search (template name / note, debounced), status chips, mode, owner scope (admins, or staff
// when the team may view). State lives in the URL so a filtered list can be shared / reloaded. The bar is NOT
// re-mounted on navigation: the search box keeps its focus and what is being typed; a URL change from elsewhere
// ("Xoá bộ lọc", back button) still resets it. While the new list loads, the chips show the choice at once
// (optimistic) and a spinner replaces the search icon (`data-filters-pending` lets the page dim the old list).
import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import { Cancel01Icon, Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { SegmentedControl } from "@/components/app"
import { Spinner } from "@/components/ui/spinner"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { library as t } from "@/lib/i18n/vi/library"
import {
  libraryFiltersQuery,
  LIBRARY_MODE_FILTERS,
  LIBRARY_STATUS_FILTERS,
  type LibraryFilters,
  type LibraryModeFilter,
  type LibraryScope,
  type LibraryStatusFilter,
} from "@/lib/schemas/library"

export function LibraryFiltersBar({
  filters,
  scope,
  showScope,
  onPendingChange,
}: {
  filters: LibraryFilters
  /** effective scope (default resolved on the server) */
  scope: LibraryScope
  showScope: boolean
  onPendingChange?: (pending: boolean) => void
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [pending, startTransition] = React.useTransition()
  const [shown, setShown] = React.useOptimistic(
    { ...filters, scope },
    (cur, next: Partial<LibraryFilters>) => ({ ...cur, ...next })
  )
  const [q, setQ] = React.useState(filters.q ?? "")
  // the q this bar navigated to last, and the q of the URL seen last: a URL q that is not ours came from elsewhere
  const [pushedQ, setPushedQ] = React.useState(filters.q ?? "")
  const [seenQ, setSeenQ] = React.useState(filters.q ?? "")
  const urlQ = filters.q ?? ""
  if (urlQ !== seenQ) {
    setSeenQ(urlQ)
    if (urlQ !== pushedQ) {
      setPushedQ(urlQ)
      setQ(urlQ)
    }
  }

  React.useEffect(() => {
    onPendingChange?.(pending)
  }, [pending, onPendingChange])

  const go = React.useCallback(
    (next: Partial<LibraryFilters>) => {
      const merged = { ...filters, ...next }
      if ("q" in next) setPushedQ(next.q ?? "")
      startTransition(() => {
        setShown(next)
        router.replace(`${pathname}${libraryFiltersQuery(merged)}`, {
          scroll: false,
        })
      })
    },
    [filters, pathname, router, setShown]
  )

  // debounce the search box
  React.useEffect(() => {
    const value = q.trim()
    if (value === urlQ || value === pushedQ) return
    const id = setTimeout(() => go({ q: value || undefined }), 350)
    return () => clearTimeout(id)
  }, [q, urlQ, pushedQ, go])

  return (
    <div
      role="search"
      aria-label={t.filters.label}
      aria-busy={pending}
      data-filters-pending={pending ? "" : undefined}
      className="flex flex-col gap-3 pb-4 lg:flex-row lg:flex-wrap lg:items-center"
    >
      <InputGroup className="h-10 lg:w-72">
        <InputGroupAddon>
          {pending ? (
            <Spinner aria-hidden />
          ) : (
            <HugeiconsIcon icon={Search01Icon} strokeWidth={2} aria-hidden />
          )}
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          inputMode="search"
          enterKeyHint="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") go({ q: q.trim() || undefined })
          }}
          placeholder={t.filters.search}
          aria-label={t.filters.searchLabel}
          // our own clear button replaces the browser's (no double "x")
          className="text-base sm:text-sm [&::-webkit-search-cancel-button]:appearance-none"
        />
        {q && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              aria-label={t.filters.clearSearch}
              className="pointer-coarse:-mr-1 pointer-coarse:size-10"
              onClick={() => {
                setQ("")
                go({ q: undefined })
              }}
            >
              <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
      <div className="-mx-4 [scrollbar-width:none] overflow-x-auto px-4 lg:mx-0 lg:px-0">
        <SegmentedControl<LibraryStatusFilter>
          ariaLabel={t.filters.status}
          value={shown.status}
          onValueChange={(status) => go({ status })}
          options={LIBRARY_STATUS_FILTERS.map((s) => ({
            value: s,
            label: t.filters.statuses[s],
          }))}
          className="w-max"
        />
      </div>
      <div className="flex items-center gap-2">
        <Select
          value={shown.mode}
          onValueChange={(v) => go({ mode: v as LibraryModeFilter })}
        >
          <SelectTrigger
            aria-label={t.filters.mode}
            className="min-w-0 flex-1 lg:w-40 lg:flex-none"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LIBRARY_MODE_FILTERS.map((m) => (
              <SelectItem key={m} value={m}>
                {m === "all" ? t.filters.modeAll : t.modes[m]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {showScope && (
          <SegmentedControl<LibraryScope>
            ariaLabel={t.filters.scope}
            value={shown.scope ?? scope}
            onValueChange={(s) => go({ scope: s })}
            options={[
              { value: "mine", label: t.filters.scopes.mine },
              { value: "all", label: t.filters.scopes.all },
            ]}
            className="shrink-0"
          />
        )}
      </div>
    </div>
  )
}
