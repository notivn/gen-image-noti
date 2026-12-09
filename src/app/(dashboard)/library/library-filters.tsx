"use client"
// Filters of /library: search (batch name / template name / note, debounced), status chips, mode, owner scope (admins,
// or staff when the team may view), folder ("Chưa phân loại" or a folder, with counts), tags (batches with EVERY
// selected tag) and the view (Lưới / Danh sách). State lives in the URL so a filtered list can be shared / reloaded. The bar is NOT
// re-mounted on navigation: the search box keeps its focus and what is being typed; a URL change from elsewhere
// ("Xoá bộ lọc", back button) still resets it. While the new list loads, the chips show the choice at once
// (optimistic) and a spinner replaces the search icon (`data-filters-pending` lets the page dim the old list).
import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import {
  Cancel01Icon,
  GridViewIcon,
  ListViewIcon,
  Search01Icon,
  Tag01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { SegmentedControl } from "@/components/app"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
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
  tagKey,
  TAG_FILTER_MAX,
  UNFILED_FOLDER,
  type LibraryFilters,
  type LibraryModeFilter,
  type LibraryScope,
  type LibraryStatusFilter,
  type LibraryView,
} from "@/lib/schemas/library"

/** folder choice of the filter (counts = batches the viewer sees under the current scope) */
export interface FolderFilterOption {
  id: string
  name: string
  batchCount: number
}

const ALL_FOLDERS = "__all__"

export function LibraryFiltersBar({
  filters,
  scope,
  showScope,
  folders,
  unfiledCount,
  tagOptions,
  onPendingChange,
}: {
  filters: LibraryFilters
  /** effective scope (default resolved on the server) */
  scope: LibraryScope
  showScope: boolean
  folders: FolderFilterOption[]
  unfiledCount: number
  /** existing tags the viewer can see (most used first) */
  tagOptions: string[]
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
      <div className="flex items-center gap-2 lg:flex-1">
        <Select
          value={shown.folder ?? ALL_FOLDERS}
          onValueChange={(v) =>
            go({ folder: v === ALL_FOLDERS ? undefined : v })
          }
        >
          <SelectTrigger
            aria-label={t.filters.folder}
            className="min-w-0 flex-1 lg:w-48 lg:flex-none"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_FOLDERS}>{t.filters.folderAll}</SelectItem>
            <SelectItem value={UNFILED_FOLDER}>
              {t.filters.folderCount(t.filters.folderNone, unfiledCount)}
            </SelectItem>
            {folders.map((f) => (
              <SelectItem key={f.id} value={f.id}>
                {t.filters.folderCount(f.name, f.batchCount)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <TagFilter
          options={tagOptions}
          value={shown.tags ?? []}
          onChange={(tags) => go({ tags: tags.length > 0 ? tags : undefined })}
        />
        <SegmentedControl<LibraryView>
          ariaLabel={t.filters.view}
          value={shown.view}
          onValueChange={(view) => go({ view })}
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
                <span className="max-sm:sr-only">{t.filters.views[v]}</span>
              </span>
            ),
          }))}
          className="shrink-0 lg:ml-auto"
        />
      </div>
    </div>
  )
}

/** "Thẻ" picker: search + check several existing tags (AND). Selected tags missing from the options stay listed. */
function TagFilter({
  options,
  value,
  onChange,
}: {
  options: string[]
  value: string[]
  onChange: (tags: string[]) => void
}) {
  const [open, setOpen] = React.useState(false)
  const selectedKeys = new Set(value.map(tagKey))
  const extra = value.filter(
    (v) => !options.some((o) => tagKey(o) === tagKey(v))
  )
  const all = [...extra, ...options]
  const toggle = (tag: string) => {
    const key = tagKey(tag)
    if (selectedKeys.has(key)) onChange(value.filter((v) => tagKey(v) !== key))
    else if (value.length < TAG_FILTER_MAX) onChange([...value, tag])
  }
  const label =
    value.length === 0
      ? t.filters.tagsAll
      : value.length === 1
        ? t.filters.tagsOne(value[0]!)
        : t.filters.tagsSome(value.length)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          aria-label={`${t.filters.tags}: ${label}`}
          className="h-10 min-w-0 flex-1 justify-start rounded-4xl lg:w-44 lg:flex-none"
        >
          <HugeiconsIcon
            icon={Tag01Icon}
            strokeWidth={2}
            data-icon="inline-start"
            aria-hidden
          />
          <span
            className={
              value.length === 0 ? "truncate text-muted-foreground" : "truncate"
            }
          >
            {label}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(20rem,calc(100vw-2rem))] gap-0 p-1"
      >
        {all.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">
            {t.filters.tagsEmpty}
          </p>
        ) : (
          <Command>
            <CommandInput
              placeholder={t.filters.tagsSearch}
              aria-label={t.filters.tagsSearch}
              className="text-base sm:text-sm"
            />
            <CommandList>
              <CommandEmpty>{t.filters.tagsNoMatch}</CommandEmpty>
              <CommandGroup>
                {all.map((tag) => (
                  <CommandItem
                    key={tagKey(tag)}
                    value={tag}
                    data-checked={selectedKeys.has(tagKey(tag))}
                    onSelect={() => toggle(tag)}
                    className="pointer-coarse:min-h-10"
                  >
                    <span className="truncate">{tag}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
            <p className="px-3 pt-1 pb-2 text-xs text-muted-foreground">
              {t.filters.tagsHint}
            </p>
            {value.length > 0 && (
              <div className="border-t p-1">
                <Button
                  variant="ghost"
                  className="h-10 w-full justify-center md:h-9"
                  onClick={() => {
                    onChange([])
                    setOpen(false)
                  }}
                >
                  {t.filters.tagsClear}
                </Button>
              </div>
            )}
          </Command>
        )}
      </PopoverContent>
    </Popover>
  )
}
