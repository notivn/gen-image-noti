"use client"
// Filters of /library: search (batch name / template name / note, debounced), status chips, mode, owner scope (admins,
// or staff when the team may view), folder ("Chưa phân loại" or a folder, with counts) and tags (batches with EVERY
// selected tag); the view (Lưới / Danh sách) is in the results toolbar (view-toggle.tsx).
// Layout (the page is one flat workspace, page.tsx):
// - phones: search + a "Lọc" button (mode / scope / folder / tags in a bottom sheet), status chips scroll sideways;
// - md / lg: a strip across the top of the workspace (border-b), every control inline;
// - xl+: the left column of the workspace (border-r, full height), its content sticky under the top bar.
// State lives in the URL so a filtered list can be shared / reloaded. The bar is NOT re-mounted on navigation: the
// search box keeps its focus and what is being typed; a URL change from elsewhere ("Xoá bộ lọc", back button) still
// resets it. While the new list loads, the controls show the choice at once (optimistic) and a spinner replaces the
// search icon (`data-filters-pending` lets the page dim the old list).
import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import {
  Cancel01Icon,
  FilterHorizontalIcon,
  Search01Icon,
  Tag01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { SegmentedControl } from "@/components/app"
import { PanelHeader } from "@/components/app/panel"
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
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
  hasActiveFilters,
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
} from "@/lib/schemas/library"

/** folder choice of the filter (counts = batches the viewer sees under the current scope) */
export interface FolderFilterOption {
  id: string
  name: string
  batchCount: number
}

const ALL_FOLDERS = "__all__"

type Shown = LibraryFilters & { scope?: LibraryScope }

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
  const [shown, setShown] = React.useOptimistic<Shown, Partial<Shown>>(
    { ...filters, scope },
    (cur, next) => ({ ...cur, ...next })
  )
  const [q, setQ] = React.useState(filters.q ?? "")
  const [sheetOpen, setSheetOpen] = React.useState(false)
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

  const active = hasActiveFilters(shown)
  const clearAll = () => {
    setQ("")
    go({
      q: undefined,
      status: "all",
      mode: "all",
      folder: undefined,
      tags: undefined,
    })
  }
  // filters hidden behind "Lọc" on phones (the status chips and the search stay visible)
  const moreCount =
    (shown.mode !== "all" ? 1 : 0) +
    (shown.folder ? 1 : 0) +
    ((shown.tags?.length ?? 0) > 0 ? 1 : 0)

  const secondary = (inSheet: boolean) => (
    <SecondaryFilters
      inSheet={inSheet}
      shown={shown}
      scope={scope}
      showScope={showScope}
      folders={folders}
      unfiledCount={unfiledCount}
      tagOptions={tagOptions}
      go={go}
    />
  )

  return (
    <div
      role="search"
      aria-label={t.filters.label}
      aria-busy={pending}
      data-filters-pending={pending ? "" : undefined}
      className="flex flex-col gap-3 pb-4 md:border-b md:p-4 lg:flex-row lg:flex-wrap lg:items-center lg:gap-2 lg:px-5 xl:w-72 xl:shrink-0 xl:flex-col xl:flex-nowrap xl:items-stretch xl:gap-0 xl:border-r xl:border-b-0 xl:p-0 2xl:w-80"
    >
      <div className="contents xl:sticky xl:top-[var(--app-topbar-offset,0px)] xl:flex xl:max-h-[calc(100dvh-var(--app-topbar-offset,0px))] xl:flex-col xl:overflow-y-auto">
        <PanelHeader
          title={t.filters.title}
          className="hidden xl:flex xl:min-h-16 xl:items-center xl:py-2"
          aside={
            active && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 px-2"
                onClick={clearAll}
              >
                {t.filters.clear}
              </Button>
            )
          }
        />
        <div className="contents xl:flex xl:flex-col xl:gap-5 xl:p-5">
          <div className="flex items-center gap-2 lg:contents">
            <InputGroup className="h-10 min-w-0 flex-1 lg:w-72 lg:flex-none xl:w-full">
              <InputGroupAddon>
                {pending ? (
                  <Spinner aria-hidden />
                ) : (
                  <HugeiconsIcon
                    icon={Search01Icon}
                    strokeWidth={2}
                    aria-hidden
                  />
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
                    <HugeiconsIcon
                      icon={Cancel01Icon}
                      strokeWidth={2}
                      aria-hidden
                    />
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>
            {/* phones: the other filters in a bottom sheet */}
            <Button
              variant="outline"
              className="relative h-10 shrink-0 md:hidden"
              aria-label={t.filters.moreLabel(moreCount)}
              onClick={() => setSheetOpen(true)}
            >
              <HugeiconsIcon
                icon={FilterHorizontalIcon}
                strokeWidth={2}
                data-icon="inline-start"
                aria-hidden
              />
              {t.filters.more}
              {moreCount > 0 && (
                <span
                  aria-hidden
                  className="flex size-5 items-center justify-center rounded-full bg-foreground text-[11px] font-semibold text-background tabular-nums"
                >
                  {moreCount}
                </span>
              )}
            </Button>
          </div>
          <FilterField label={t.filters.status}>
            <div className="-mx-4 [scrollbar-width:none] overflow-x-auto px-4 md:mx-0 md:px-0 xl:overflow-visible">
              <SegmentedControl<LibraryStatusFilter>
                ariaLabel={t.filters.status}
                value={shown.status}
                onValueChange={(status) => go({ status })}
                options={LIBRARY_STATUS_FILTERS.map((s) => ({
                  value: s,
                  label: t.filters.statuses[s],
                }))}
                className="w-max xl:flex xl:w-full xl:flex-wrap"
              />
            </div>
          </FilterField>
          <div className="hidden md:flex md:flex-wrap md:items-center md:gap-2 lg:contents">
            {secondary(false)}
          </div>
        </div>
      </div>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[85dvh] gap-0 rounded-t-3xl pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          <SheetHeader className="p-4 pr-14 pb-2">
            <SheetTitle>{t.filters.sheetTitle}</SheetTitle>
            <SheetDescription>{t.filters.sheetDescription}</SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 py-2">
            {secondary(true)}
          </div>
          <SheetFooter className="flex-row gap-2 p-4">
            {active && (
              <Button
                variant="outline"
                className="h-10 flex-1"
                onClick={() => {
                  clearAll()
                  setSheetOpen(false)
                }}
              >
                {t.filters.clear}
              </Button>
            )}
            <Button
              variant="secondary"
              className="h-10 flex-[2]"
              onClick={() => setSheetOpen(false)}
            >
              {t.filters.sheetDone}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  )
}

/** Mode, owner scope, folder and tags: inline (md+, the xl column) or stacked with captions (phones' sheet). */
function SecondaryFilters({
  inSheet,
  shown,
  scope,
  showScope,
  folders,
  unfiledCount,
  tagOptions,
  go,
}: {
  inSheet: boolean
  shown: Shown
  scope: LibraryScope
  showScope: boolean
  folders: FolderFilterOption[]
  unfiledCount: number
  tagOptions: string[]
  go: (next: Partial<LibraryFilters>) => void
}) {
  const full = inSheet ? "w-full" : undefined
  return (
    <>
      <FilterField label={t.filters.mode} stacked={inSheet}>
        <Select
          value={shown.mode}
          onValueChange={(v) => go({ mode: v as LibraryModeFilter })}
        >
          <SelectTrigger
            aria-label={t.filters.mode}
            className={cn("h-10", full ?? "w-40 xl:w-full")}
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
      </FilterField>
      {showScope && (
        <FilterField label={t.filters.scope} stacked={inSheet}>
          <SegmentedControl<LibraryScope>
            ariaLabel={t.filters.scope}
            value={shown.scope ?? scope}
            onValueChange={(s) => go({ scope: s })}
            options={[
              { value: "mine", label: t.filters.scopes.mine },
              { value: "all", label: t.filters.scopes.all },
            ]}
            className={cn(
              "shrink-0",
              inSheet ? "flex w-full" : "xl:flex xl:w-full"
            )}
          />
        </FilterField>
      )}
      <FilterField label={t.filters.folder} stacked={inSheet}>
        <Select
          value={shown.folder ?? ALL_FOLDERS}
          onValueChange={(v) =>
            go({ folder: v === ALL_FOLDERS ? undefined : v })
          }
        >
          <SelectTrigger
            aria-label={t.filters.folder}
            className={cn("h-10", full ?? "w-48 xl:w-full")}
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
      </FilterField>
      <FilterField label={t.filters.tags} stacked={inSheet}>
        <TagFilter
          options={tagOptions}
          value={shown.tags ?? []}
          onChange={(tags) => go({ tags: tags.length > 0 ? tags : undefined })}
          className={full ?? "w-44 xl:w-full"}
        />
      </FilterField>
    </>
  )
}

/**
 * One control of the filters. Inline (md / lg strip) the wrapper is `contents` (the control sits in the row, named by
 * its aria-label); in the xl column and the phones' sheet (`stacked`) it shows a visible caption above the control.
 */
function FilterField({
  label,
  stacked,
  children,
}: {
  label: string
  stacked?: boolean
  children: React.ReactNode
}) {
  return (
    <div
      className={
        stacked
          ? "flex min-w-0 flex-col gap-1.5"
          : "contents xl:flex xl:min-w-0 xl:flex-col xl:gap-1.5"
      }
    >
      <p
        aria-hidden
        className={cn(
          "text-[13px] leading-5 font-medium text-muted-foreground",
          !stacked && "hidden xl:block"
        )}
      >
        {label}
      </p>
      {children}
    </div>
  )
}

/** "Thẻ" picker: search + check several existing tags (AND). Selected tags missing from the options stay listed. */
function TagFilter({
  options,
  value,
  onChange,
  className,
}: {
  options: string[]
  value: string[]
  onChange: (tags: string[]) => void
  className?: string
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
          className={cn("h-10 min-w-0 justify-start rounded-4xl", className)}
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
