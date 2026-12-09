"use client"

// Kho -> Prompt mẫu list. Admins: on/off switch, "Chạy thử 1 ảnh", edit, duplicate, delete (archive when used).
// Staff: read-only cards with "Xem prompt" and "Dùng mẫu này" (opens the studio pre-filled).
import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Copy01Icon,
  Delete02Icon,
  Edit02Icon,
  MoreVerticalIcon,
  PlayIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { ConfirmDialog, SegmentedControl, ToneBadge } from "@/components/app"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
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

import type { PromptTemplateActions, PromptTemplateListItem } from "./types"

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
  isAdmin,
  actions,
}: {
  templates: PromptTemplateListItem[]
  isAdmin: boolean
  actions?: PromptTemplateActions
}) {
  const [filter, setFilter] = React.useState<Filter>("all")
  const shown = templates.filter((x) => filter === "all" || x.mode === filter)
  const options = [
    { value: "all" as const, label: `${t.filterAll} ${templates.length}` },
    ...(["feedback", "compose"] as const).map((m) => ({
      value: m,
      label: `${t.modes[m]} ${templates.filter((x) => x.mode === m).length}`,
    })),
  ]
  return (
    <div className="flex flex-col gap-3">
      <SegmentedControl
        value={filter}
        onValueChange={setFilter}
        options={options}
        ariaLabel={t.filterLabel}
        fill="mobile"
      />
      {!isAdmin && (
        <p className="text-[13px] text-muted-foreground">{t.staffHint}</p>
      )}
      <ul
        aria-label={t.listLabel}
        className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3"
      >
        {shown.map((tpl) => (
          <li key={tpl.id}>
            {isAdmin && actions ? (
              <AdminCard tpl={tpl} actions={actions} />
            ) : (
              <StaffCard tpl={tpl} />
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Meta({ tpl }: { tpl: PromptTemplateListItem }) {
  return (
    <p className="flex flex-wrap gap-x-2 text-[13px] leading-5 text-muted-foreground tabular-nums">
      <span>{t.variationCount(tpl.variationCount)}</span>
      <span aria-hidden>·</span>
      <span>{t.defaultCount(tpl.defaultCount)}</span>
      <span aria-hidden>·</span>
      <span>{tpl.defaultAspect}</span>
      {tpl.usedInBatches > 0 && (
        <>
          <span aria-hidden>·</span>
          <span>{t.usedIn(tpl.usedInBatches)}</span>
        </>
      )}
    </p>
  )
}

function Heading({ tpl, href }: { tpl: PromptTemplateListItem; href: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className="rounded-full">
          {t.modes[tpl.mode]}
        </Badge>
        {!tpl.active && (
          <ToneBadge tone="neutral">{tAssets.inactive}</ToneBadge>
        )}
      </div>
      <Link
        href={href}
        className="text-[15px] leading-6 font-semibold underline-offset-4 after:absolute after:inset-0 after:rounded-2xl hover:underline focus-visible:outline-none"
      >
        {tpl.name}
      </Link>
      {tpl.description && (
        <p className="line-clamp-2 text-[13px] leading-5 text-muted-foreground">
          {tpl.description}
        </p>
      )}
    </div>
  )
}

function StaffCard({ tpl }: { tpl: PromptTemplateListItem }) {
  return (
    <Card className="relative h-full gap-3 px-4 py-4 has-[a:focus-visible]:ring-[3px] has-[a:focus-visible]:ring-ring/50 lg:px-5">
      <Heading tpl={tpl} href={`/assets/prompts/${tpl.id}`} />
      <Meta tpl={tpl} />
      <div className="relative z-10 mt-auto flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          className="pointer-coarse:h-10"
          asChild
        >
          <Link href={studioHref(tpl)}>{t.useTemplate}</Link>
        </Button>
      </div>
    </Card>
  )
}

function AdminCard({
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
    router.push(`/assets/prompts/${res.data.id}`)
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

  const switchId = `tpl-active-${tpl.id}`
  return (
    <Card className="relative h-full gap-3 px-4 py-4 has-[a:focus-visible]:ring-[3px] has-[a:focus-visible]:ring-ring/50 lg:px-5">
      <div className="flex items-start justify-between gap-3">
        <Heading tpl={tpl} href={`/assets/prompts/${tpl.id}`} />
        <div className="relative z-10 -mt-1 -mr-1 flex shrink-0 items-center">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="pointer-coarse:size-10"
                aria-label={tAssets.actionsFor(tpl.name)}
              >
                <HugeiconsIcon
                  icon={MoreVerticalIcon}
                  strokeWidth={2}
                  aria-hidden
                />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              <DropdownMenuItem asChild>
                <Link href={`/assets/prompts/${tpl.id}`}>
                  <HugeiconsIcon
                    icon={Edit02Icon}
                    strokeWidth={2}
                    aria-hidden
                  />
                  {t.edit}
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
                <HugeiconsIcon
                  icon={Delete02Icon}
                  strokeWidth={2}
                  aria-hidden
                />
                {t.delete}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <Meta tpl={tpl} />
      <div className="relative z-10 mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <label
          htmlFor={switchId}
          className="flex min-h-10 cursor-pointer items-center gap-2 text-sm"
        >
          <Switch
            id={switchId}
            checked={active}
            disabled={busy}
            onCheckedChange={(v) => void toggle(v)}
            aria-label={t.activeLabel(tpl.name)}
          />
          <span className={active ? "font-medium" : "text-muted-foreground"}>
            {active ? t.fields.active : tAssets.inactive}
          </span>
        </label>
        <Button
          variant="outline"
          size="sm"
          className="pointer-coarse:h-10"
          asChild
        >
          <Link href={studioHref(tpl, 1)}>
            <HugeiconsIcon
              icon={PlayIcon}
              strokeWidth={2}
              data-icon="inline-start"
              aria-hidden
            />
            {t.tryOne}
          </Link>
        </Button>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t.deleteTitle(tpl.name)}
        description={t.deleteDescription}
        confirmLabel={t.delete}
        destructive
        onConfirm={remove}
      />
    </Card>
  )
}
