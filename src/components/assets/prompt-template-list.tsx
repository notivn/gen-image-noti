"use client"

// Quản trị → Prompt mẫu list (/settings/prompts, admins): the Kho workspace (kho-layout.tsx): filters (mode, "Chỉ mẫu
// gắn sao", search, label chips) + the results of slot-style rows (2-4 columns on wide screens), starred templates first in their own
// group. Each row: per-user star, on/off switch, menu (Sửa, Chạy thử 1 ảnh, Nhân bản, Xoá - archive when used).
import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Copy01Icon,
  Delete02Icon,
  Edit02Icon,
  MoreVerticalIcon,
  NoteEditIcon,
  PlayIcon,
  StarIcon,
  UserMultipleIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"
import { toast } from "sonner"

import { ConfirmDialog, SegmentedControl, ToneBadge } from "@/components/app"
import { SearchTagFilter } from "@/components/tag-filter/search-tag-filter"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Switch } from "@/components/ui/switch"
import { assets as tAssets } from "@/lib/i18n/vi/assets"
import { common } from "@/lib/i18n/vi/common"
import { filterItems, tagCounts } from "@/lib/tag-filter"

import { KhoLayout } from "./kho-layout"
import { promptHref } from "./prompt-routes"
import type {
  PromptTemplateActions,
  PromptTemplateListItem,
  PromptTemplateRow,
} from "./types"

const t = tAssets.prompts

type Filter = "all" | "feedback" | "compose"

export function studioHref(
  tpl: { id: string; mode: "feedback" | "compose" },
  count?: number
) {
  const q = new URLSearchParams({ mode: tpl.mode, template: tpl.id })
  if (count) q.set("count", String(count))
  return `/studio?${q.toString()}`
}

export function PromptTemplateList({
  templates,
  actions,
}: {
  templates: PromptTemplateRow[]
  actions: PromptTemplateActions
}) {
  const [filter, setFilter] = React.useState<Filter>("all")
  const [starOnly, setStarOnly] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const [selectedTags, setSelectedTags] = React.useState<string[]>([])
  // optimistic stars (id -> starred) until the server value comes back with the refresh
  const [stars, setStars] = React.useState<Record<string, boolean>>({})
  const rows = React.useMemo(
    () =>
      templates
        .map((x) => ({ ...x, starred: stars[x.id] ?? x.starred }))
        // starred first, otherwise the server order
        .sort((a, b) => Number(b.starred) - Number(a.starred)),
    [templates, stars]
  )
  const starredCount = rows.filter((x) => x.starred).length
  const inMode = React.useMemo(
    () =>
      rows.filter(
        (x) =>
          (filter === "all" || x.mode === filter) && (!starOnly || x.starred)
      ),
    [rows, filter, starOnly]
  )
  const shown = React.useMemo(
    () =>
      filterItems(
        inMode.map((x) => ({ ...x, text: x.description })),
        query,
        selectedTags
      ),
    [inMode, query, selectedTags]
  )
  const chipTags = React.useMemo(() => tagCounts(inMode), [inMode])
  // short labels (no counts) so the three segments fit the 17rem filter column; the list header shows the count
  const options = [
    { value: "all" as const, label: t.filterAll },
    ...(["feedback", "compose"] as const).map((m) => ({
      value: m,
      label: t.modes[m],
    })),
  ]

  async function toggleStar(tpl: PromptTemplateRow, next: boolean) {
    setStars((s) => ({ ...s, [tpl.id]: next }))
    const res = await actions
      .setStar({ id: tpl.id, starred: next })
      .catch(() => null)
    if (!res || !res.ok) {
      setStars((s) => ({ ...s, [tpl.id]: !next }))
      toast.error(res && !res.ok ? res.error : t.starFailed)
      return
    }
    toast.success(next ? t.starOn : t.starOff)
  }

  const starredShown = shown.filter((x) => x.starred)
  const otherShown = shown.filter((x) => !x.starred)
  // two groups only when both have rows (the star filter shows one group anyway)
  const grouped = !starOnly && starredShown.length > 0 && otherShown.length > 0
  const list = (items: typeof shown, label: string) => (
    <ul
      aria-label={label}
      className="grid grid-cols-1 gap-2 @3xl/kho:grid-cols-2 @3xl/kho:gap-3 @6xl/kho:grid-cols-3 @min-[100rem]/kho:grid-cols-4"
    >
      {items.map((tpl) => (
        <li key={tpl.id} className="min-w-0">
          <TemplateRow tpl={tpl} actions={actions} onToggleStar={toggleStar} />
        </li>
      ))}
    </ul>
  )

  return (
    <KhoLayout
      title={t.page.title}
      hint={t.panelHint}
      shown={shown.length}
      total={templates.length}
      filters={
        <>
          <SegmentedControl
            value={filter}
            onValueChange={setFilter}
            options={options}
            ariaLabel={t.filterLabel}
            fill="always"
            className="xl:[&>button]:px-1.5! xl:[&>button]:text-[13px]!"
          />
          <Button
            type="button"
            variant="outline"
            aria-pressed={starOnly}
            disabled={starredCount === 0 && !starOnly}
            onClick={() => setStarOnly((v) => !v)}
            className={cn(
              "h-10 justify-start md:h-9",
              starOnly &&
                "border-warning/40 bg-warning/10 text-foreground hover:bg-warning/15"
            )}
          >
            <HugeiconsIcon
              icon={StarIcon}
              strokeWidth={2}
              data-icon="inline-start"
              aria-hidden
              className={cn(
                "text-warning",
                starOnly && "[&_path]:fill-current"
              )}
            />
            {t.starredOnly(starredCount)}
          </Button>
          <SearchTagFilter
            query={query}
            onQueryChange={setQuery}
            tags={chipTags}
            selected={selectedTags}
            onSelectedChange={setSelectedTags}
            searchPlaceholder={t.searchPlaceholder}
            searchLabel={t.searchLabel}
            wrapTags
          />
        </>
      }
    >
      {shown.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-4 py-8 text-center">
          <p className="text-sm text-muted-foreground">
            {common.tagFilter.noMatch}
          </p>
          <Button
            type="button"
            variant="outline"
            className="h-10 md:h-9"
            onClick={() => {
              setFilter("all")
              setStarOnly(false)
              setQuery("")
              setSelectedTags([])
            }}
          >
            {common.tagFilter.resetFilters}
          </Button>
        </div>
      ) : grouped ? (
        <div className="flex flex-col gap-5">
          <section className="flex flex-col gap-2.5">
            <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-muted-foreground">
              <HugeiconsIcon
                icon={StarIcon}
                strokeWidth={2}
                aria-hidden
                className="size-3.5 text-warning [&_path]:fill-current"
              />
              {t.starredGroup(starredShown.length)}
            </h3>
            {list(starredShown, t.starredGroup(starredShown.length))}
          </section>
          <section className="flex flex-col gap-2.5">
            <h3 className="text-[13px] font-semibold text-muted-foreground">
              {t.otherGroup(otherShown.length)}
            </h3>
            {list(otherShown, t.otherGroup(otherShown.length))}
          </section>
        </div>
      ) : (
        list(shown, t.listLabel)
      )}
    </KhoLayout>
  )
}

function Meta({ tpl }: { tpl: PromptTemplateListItem }) {
  return (
    <p className="truncate text-xs leading-5 text-muted-foreground tabular-nums">
      {[
        t.variationCount(tpl.variationCount),
        t.defaultCount(tpl.defaultCount),
        tpl.defaultAspect,
        ...(tpl.usedInBatches > 0 ? [t.usedIn(tpl.usedInBatches)] : []),
      ].join(" · ")}
    </p>
  )
}

/**
 * One template as a slot-style row (Tạo ảnh look): icon tile, mode label, name (the row link to the editor),
 * description, counts; on the right the star, the on/off switch and the actions menu.
 */
function TemplateRow({
  tpl,
  actions,
  onToggleStar,
}: {
  tpl: PromptTemplateRow
  actions: PromptTemplateActions
  onToggleStar: (tpl: PromptTemplateRow, next: boolean) => void
}) {
  return (
    <div className="relative flex h-full items-center gap-3 rounded-xl border bg-card px-3 py-2.5 transition-colors has-[[data-row-link]:focus-visible]:ring-[3px] has-[[data-row-link]:focus-visible]:ring-ring/50 has-[[data-row-link]:hover]:bg-muted/40">
      <span
        aria-hidden
        className={cn(
          "flex size-12 shrink-0 items-center justify-center rounded-lg [&_svg]:size-5",
          tpl.active
            ? "bg-brand-red/10 text-brand-ink"
            : "bg-muted text-muted-foreground"
        )}
      >
        <HugeiconsIcon
          icon={tpl.mode === "compose" ? UserMultipleIcon : NoteEditIcon}
          strokeWidth={2}
        />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
          <span className="truncate">{t.modes[tpl.mode]}</span>
          {!tpl.active && (
            <ToneBadge tone="neutral" className="shrink-0">
              {tAssets.inactive}
            </ToneBadge>
          )}
        </p>
        <Link
          href={promptHref(tpl.id)}
          data-row-link
          className="truncate text-sm leading-5 font-semibold outline-none after:absolute after:inset-0 after:rounded-xl"
        >
          {tpl.name}
        </Link>
        {tpl.description && (
          <p className="truncate text-xs leading-5 text-muted-foreground">
            {tpl.description}
          </p>
        )}
        <Meta tpl={tpl} />
      </div>
      <div className="relative z-10 flex shrink-0 items-center">
        <StarButton
          name={tpl.name}
          starred={tpl.starred}
          onToggle={(next) => onToggleStar(tpl, next)}
        />
        <AdminControls tpl={tpl} actions={actions} />
      </div>
    </div>
  )
}

/** Per-user star (aria-pressed): starred templates come first here and in the Tạo ảnh picker. */
export function StarButton({
  name,
  starred,
  onToggle,
  className,
}: {
  name: string
  starred: boolean
  onToggle: (next: boolean) => void
  className?: string
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn(
        "size-10",
        starred ? "text-warning hover:text-warning" : "text-muted-foreground",
        className
      )}
      aria-pressed={starred}
      aria-label={starred ? t.unstar(name) : t.star(name)}
      title={t.starHint}
      onClick={() => onToggle(!starred)}
    >
      <HugeiconsIcon
        icon={StarIcon}
        strokeWidth={2}
        aria-hidden
        className={cn(starred && "[&_path]:fill-current")}
      />
    </Button>
  )
}

function AdminControls({
  tpl,
  actions,
}: {
  tpl: PromptTemplateListItem
  actions: PromptTemplateActions
}) {
  const router = useRouter()
  // optimistic value while the action runs; the server value wins again after the refresh
  const [optimistic, setOptimistic] = React.useState<boolean | null>(null)
  const active = optimistic ?? tpl.active
  const [busy, setBusy] = React.useState(false)
  const [confirmDelete, setConfirmDelete] = React.useState(false)

  async function toggle(next: boolean) {
    setOptimistic(next)
    setBusy(true)
    try {
      const res = await actions.setActive({ id: tpl.id, active: next })
      if (!res.ok) return toast.error(res.error)
      toast.success(res.message ?? (next ? t.activeOn : t.activeOff))
      router.refresh()
    } catch {
      toast.error(common.networkError)
    } finally {
      setBusy(false)
      React.startTransition(() => setOptimistic(null))
    }
  }

  async function duplicate() {
    const res = await actions.duplicate({ id: tpl.id }).catch(() => null)
    if (!res) return toast.error(common.networkError)
    if (!res.ok) return toast.error(res.error)
    toast.success(res.message ?? t.duplicated)
    router.push(promptHref(res.data.id))
  }

  async function remove() {
    const res = await actions.remove({ id: tpl.id }).catch(() => null)
    if (!res) {
      toast.error(common.networkError)
      return false
    }
    if (!res.ok) {
      toast.error(res.error)
      return false
    }
    toast.success(res.message ?? t.deleted)
    router.refresh()
  }

  return (
    <>
      {/* 40px tall hit area around the switch (touch target) */}
      <span className="flex size-10 items-center justify-center">
        <Switch
          checked={active}
          disabled={busy}
          onCheckedChange={(v) => void toggle(v)}
          aria-label={t.activeLabel(tpl.name)}
        />
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-10"
            aria-label={tAssets.actionsFor(tpl.name)}
          >
            <HugeiconsIcon
              icon={MoreVerticalIcon}
              strokeWidth={2}
              aria-hidden
            />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem asChild>
            <Link href={promptHref(tpl.id)}>
              <HugeiconsIcon icon={Edit02Icon} strokeWidth={2} aria-hidden />
              {t.edit}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={studioHref(tpl, 1)}>
              <HugeiconsIcon icon={PlayIcon} strokeWidth={2} aria-hidden />
              {t.tryOne}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void duplicate()}>
            <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden />
            {t.duplicate}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setConfirmDelete(true)}
          >
            <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden />
            {t.delete}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t.deleteTitle(tpl.name)}
        description={t.deleteDescription}
        confirmLabel={t.delete}
        destructive
        onConfirm={remove}
      />
    </>
  )
}
