"use client"
// /library/shares list: one flat full-height workspace like /library (md+: a single framed surface; phones: no frame).
// Toolbar strip: count + status filter (?status=). Each row: the image (tap -> lightbox), batch + image number (link to
// the batch), status, who may open it, expiry, views; actions: copy link, open, edit (mode / password / expiry /
// download), revoke (row stays as "Đã thu hồi"), delete (row gone). Staff only ever receive their own links.
import * as React from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import {
  Album01Icon,
  Copy01Icon,
  Delete02Icon,
  Image02Icon,
  LinkSquare02Icon,
  MoreVerticalIcon,
  PencilEdit02Icon,
  Unlink04Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import {
  ConfirmDialog,
  RelativeTime,
  SegmentedControl,
  useCopy,
} from "@/components/app"
import { mediaSrc } from "@/components/library/batch-poll"
import { ZoomableImage } from "@/components/media"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { ActionResult } from "@/lib/action-result"
import { batchTitle } from "@/lib/batch-title"
import { common } from "@/lib/i18n/vi/common"
import { shareLinks as t } from "@/lib/i18n/vi/share-links"
import {
  SHARE_LIST_FILTERS,
  type ShareListFilter,
} from "@/lib/schemas/share-links"

import { ShareLinkForm } from "./share-link-form"
import { expiryText, ShareModeLabel, ShareStatusBadge } from "./share-link-meta"
import type { ShareLinkView } from "./types"

export interface ShareLinksViewActions {
  update: (input: unknown) => Promise<ActionResult>
  revoke: (input: unknown) => Promise<ActionResult>
  remove: (input: unknown) => Promise<ActionResult>
}

type Confirm = { kind: "revoke" | "delete"; id: string }

export function ShareLinksFilter({ filter }: { filter: ShareListFilter }) {
  const router = useRouter()
  const params = useSearchParams()
  const [pending, start] = React.useTransition()
  return (
    <SegmentedControl
      value={filter}
      onValueChange={(v) => {
        const next = new URLSearchParams(params.toString())
        if (v === "all") next.delete("status")
        else next.set("status", v)
        const q = next.toString()
        start(() => router.replace(`/library/shares${q ? `?${q}` : ""}`))
      }}
      options={SHARE_LIST_FILTERS.map((f) => ({
        value: f,
        label: t.filters[f],
      }))}
      ariaLabel={t.filters.label}
      fill="mobile"
      className={pending ? "opacity-70" : undefined}
    />
  )
}

function Row({
  link,
  showCreator,
  timeZone,
  onEdit,
  onConfirm,
}: {
  link: ShareLinkView
  showCreator: boolean
  timeZone: string
  onEdit: () => void
  onConfirm: (c: Confirm) => void
}) {
  const { copy } = useCopy({ toastMessage: t.toast.copied })
  const title = batchTitle({
    name: link.batchName,
    templateName: link.templateName,
  })
  const n = link.itemIdx + 1
  const alt = t.list.thumbAlt(title, n)
  const revoked = link.status === "revoked"
  return (
    <li
      data-share-link-id={link.id}
      className="flex items-start gap-3 py-3 md:px-4 lg:grid lg:grid-cols-[minmax(0,1fr)_13rem_12rem_auto] lg:items-center lg:gap-4 lg:px-5"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3 lg:items-center">
        {link.outputAssetId && link.thumbAssetId ? (
          <ZoomableImage
            images={[{ src: mediaSrc(link.outputAssetId), alt }]}
            label={alt}
            className="size-14 shrink-0 overflow-hidden rounded-xl bg-muted"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- auth-gated media route, 512 px WebP */}
            <img
              src={mediaSrc(link.thumbAssetId)}
              alt={alt}
              loading="lazy"
              decoding="async"
              className="size-14 object-cover"
            />
          </ZoomableImage>
        ) : (
          <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
            <HugeiconsIcon
              icon={Image02Icon}
              strokeWidth={1.75}
              className="size-6"
              aria-hidden
            />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <Link
              href={`/library/${link.batchId}`}
              className="min-w-0 truncate text-sm leading-5 font-semibold underline-offset-4 hover:underline"
            >
              {title}
            </Link>
            <span className="shrink-0 text-sm text-muted-foreground">
              · {t.list.imageOf(n)}
            </span>
            <ShareStatusBadge status={link.status} />
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs leading-5 text-muted-foreground">
            <span className="lg:hidden">
              <ShareModeLabel mode={link.mode} />
            </span>
            <span className="lg:hidden" aria-hidden>
              ·
            </span>
            <span>
              {t.list.createdAt("")}
              <RelativeTime value={link.createdAt} />
            </span>
            {showCreator && link.createdByName && (
              <>
                <span aria-hidden>·</span>
                <span>{t.list.by(link.createdByName)}</span>
              </>
            )}
          </p>
          <p className="text-xs leading-5 text-muted-foreground lg:hidden">
            {expiryText(link, timeZone)} · {t.list.views(link.viewCount)}
          </p>
          {!link.url && !revoked && (
            <p className="mt-1 text-xs leading-4 text-warning-strong">
              {t.list.noUrl}
            </p>
          )}
        </div>
      </div>
      <div className="hidden min-w-0 flex-col text-sm lg:flex">
        <ShareModeLabel mode={link.mode} />
        <span className="truncate text-xs text-muted-foreground">
          {expiryText(link, timeZone)}
        </span>
      </div>
      <div className="hidden min-w-0 flex-col text-sm tabular-nums lg:flex">
        <span>{t.list.views(link.viewCount)}</span>
        <span className="truncate text-xs text-muted-foreground">
          {link.lastViewedAt ? (
            <>
              {t.list.lastViewed("")}
              <RelativeTime value={link.lastViewedAt} />
            </>
          ) : (
            t.list.neverViewed
          )}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {link.url && !revoked && (
          <Button
            variant="outline"
            size="sm"
            className="max-sm:size-10 max-sm:px-0 pointer-coarse:h-10"
            onClick={() => void copy(link.url!)}
            aria-label={t.list.copy}
          >
            <HugeiconsIcon
              icon={Copy01Icon}
              strokeWidth={2}
              data-icon="inline-start"
              aria-hidden
            />
            <span className="max-sm:sr-only">{t.list.copy}</span>
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t.list.actions}
              className="pointer-coarse:size-10"
            >
              <HugeiconsIcon
                icon={MoreVerticalIcon}
                strokeWidth={2}
                aria-hidden
              />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            {link.url && !revoked && (
              <DropdownMenuItem asChild>
                <a href={link.url} target="_blank" rel="noopener noreferrer">
                  <HugeiconsIcon
                    icon={LinkSquare02Icon}
                    strokeWidth={2}
                    aria-hidden
                  />
                  {t.list.open}
                </a>
              </DropdownMenuItem>
            )}
            {!revoked && (
              <DropdownMenuItem onSelect={onEdit}>
                <HugeiconsIcon
                  icon={PencilEdit02Icon}
                  strokeWidth={2}
                  aria-hidden
                />
                {t.list.edit}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild>
              <Link href={`/library/${link.batchId}`}>
                <HugeiconsIcon icon={Album01Icon} strokeWidth={2} aria-hidden />
                {t.list.openBatch}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {!revoked && (
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => onConfirm({ kind: "revoke", id: link.id })}
              >
                <HugeiconsIcon
                  icon={Unlink04Icon}
                  strokeWidth={2}
                  aria-hidden
                />
                {t.list.revoke}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => onConfirm({ kind: "delete", id: link.id })}
            >
              <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden />
              {t.list.delete}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  )
}

export function ShareLinksList({
  links,
  showCreator,
  timeZone,
  actions,
}: {
  links: ShareLinkView[]
  showCreator: boolean
  timeZone: string
  actions: ShareLinksViewActions
}) {
  const router = useRouter()
  const [editing, setEditing] = React.useState<ShareLinkView | null>(null)
  const [editOpen, setEditOpen] = React.useState(false)
  const [confirm, setConfirm] = React.useState<Confirm | null>(null)

  async function run(p: Promise<ActionResult>): Promise<boolean> {
    try {
      const res = await p
      if (!res.ok) {
        toast.error(res.error)
        return false
      }
      if (res.message) toast.success(res.message)
      router.refresh()
      return true
    } catch {
      toast.error(common.networkError)
      return false
    }
  }

  return (
    <>
      <ul className="flex flex-col divide-y">
        {links.map((l) => (
          <Row
            key={l.id}
            link={l}
            showCreator={showCreator}
            timeZone={timeZone}
            onEdit={() => {
              setEditing(l)
              setEditOpen(true)
            }}
            onConfirm={setConfirm}
          />
        ))}
      </ul>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t.dialog.editTitle}</DialogTitle>
            <DialogDescription>{t.dialog.editDescription}</DialogDescription>
          </DialogHeader>
          {editing && (
            <ShareLinkForm
              key={editing.id}
              variant="edit"
              initial={{
                mode: editing.mode,
                allowDownload: editing.allowDownload,
                hasPassword: editing.mode === "password",
                expiresAt: editing.expiresAt,
              }}
              timeZone={timeZone}
              onCancel={() => setEditOpen(false)}
              onSubmit={async (payload) => {
                const res = await actions.update({
                  linkId: editing.id,
                  ...payload,
                })
                if (res.ok) {
                  toast.success(res.message ?? t.toast.updated)
                  setEditOpen(false)
                  router.refresh()
                }
                return res
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirm?.kind === "revoke"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t.confirm.revokeTitle}
        description={t.confirm.revokeDescription}
        confirmLabel={t.confirm.revokeConfirm}
        destructive
        onConfirm={async () => {
          if (confirm?.kind !== "revoke") return false
          const ok = await run(actions.revoke({ linkId: confirm.id }))
          if (ok) setConfirm(null)
          return ok
        }}
      />
      <ConfirmDialog
        open={confirm?.kind === "delete"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t.confirm.deleteTitle}
        description={t.confirm.deleteDescription}
        confirmLabel={t.confirm.deleteConfirm}
        destructive
        onConfirm={async () => {
          if (confirm?.kind !== "delete") return false
          const ok = await run(actions.remove({ linkId: confirm.id }))
          if (ok) setConfirm(null)
          return ok
        }}
      />
    </>
  )
}
