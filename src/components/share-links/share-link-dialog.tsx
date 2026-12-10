"use client"
// "Tạo link chia sẻ" of one library image (tile menu / lightbox of /library/[batchId]). Top: the settings form; after
// creating, the new link with Sao chép / Gửi link (system share sheet on phones) / Mở link. Bottom: the links this image
// already has (the viewer's own; every link for admins) with copy + "Thu hồi", and a way to /library/shares.
// Phones: the dialog is a bottom sheet (ui/dialog).
import * as React from "react"
import Link from "next/link"
import {
  ArrowRight01Icon,
  Copy01Icon,
  LinkSquare02Icon,
  Share08Icon,
  Unlink04Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { ConfirmDialog, CopyField, useCopy } from "@/components/app"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { common } from "@/lib/i18n/vi/common"
import { shareLinks as t } from "@/lib/i18n/vi/share-links"

import { ShareLinkForm, type ShareLinkFormPayload } from "./share-link-form"
import {
  canShareUrl,
  expiryText,
  ShareModeLabel,
  ShareStatusBadge,
  shareUrlNative,
} from "./share-link-meta"
import type {
  CreatedShareLink,
  ShareLinkActions,
  ShareLinkView,
  ShareTarget,
} from "./types"

function useCanShareUrl() {
  return React.useSyncExternalStore(
    () => () => {},
    () => canShareUrl(),
    () => false
  )
}

export function ShareLinkDialog({
  target,
  open,
  onOpenChange,
  actions,
  timeZone,
}: {
  target: ShareTarget | null
  open: boolean
  onOpenChange: (open: boolean) => void
  actions: ShareLinkActions
  timeZone: string
}) {
  const [created, setCreated] = React.useState<CreatedShareLink | null>(null)
  const [links, setLinks] = React.useState<ShareLinkView[] | null>(null)
  const [loadError, setLoadError] = React.useState(false)
  const [revokeId, setRevokeId] = React.useState<string | null>(null)
  const canNativeShare = useCanShareUrl()
  const { copy } = useCopy({ toastMessage: t.toast.copied })
  const itemId = target?.itemId ?? null

  // opening (or another image): start from the form again, reload the links
  const openKey = open ? itemId : null
  const [shownKey, setShownKey] = React.useState<string | null>(null)
  const [reloadTick, setReloadTick] = React.useState(0)
  if (openKey !== shownKey) {
    setShownKey(openKey)
    if (openKey) {
      setCreated(null)
      setLinks(null)
      setLoadError(false)
    }
  }
  const reload = () => setReloadTick((n) => n + 1)
  React.useEffect(() => {
    if (!open || !itemId) return
    let cancelled = false
    actions.listForItem({ itemId }).then(
      (res) => {
        if (cancelled) return
        if (res.ok) setLinks(res.data)
        else setLoadError(true)
      },
      () => {
        if (!cancelled) setLoadError(true)
      }
    )
    return () => {
      cancelled = true
    }
  }, [open, itemId, actions, reloadTick])

  async function create(payload: ShareLinkFormPayload) {
    if (!itemId) return { ok: false as const, error: t.errors.itemNotFound }
    const res = await actions.create({ itemId, ...payload })
    if (res.ok) {
      setCreated(res.data)
      toast.success(res.message ?? t.toast.created)
      reload()
    }
    return res
  }

  async function revoke(id: string) {
    try {
      const res = await actions.revoke({ linkId: id })
      if (!res.ok) {
        toast.error(res.error)
        return false
      }
      toast.success(res.message ?? t.toast.revoked)
      if (created && links?.find((l) => l.id === id)?.url === created.url)
        setCreated(null)
      reload()
      return true
    } catch {
      toast.error(common.networkError)
      return false
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t.dialog.title(target?.n ?? 1)}</DialogTitle>
            <DialogDescription>{t.dialog.description}</DialogDescription>
          </DialogHeader>

          {created ? (
            <section
              aria-label={t.dialog.created}
              className="flex flex-col gap-3 rounded-2xl bg-success/8 p-4 ring-1 ring-success/25"
            >
              <p className="text-sm font-semibold">{t.dialog.created}</p>
              <CopyField
                value={created.url}
                label={t.dialog.linkLabel}
                toastMessage={t.toast.copied}
              />
              <p className="text-xs text-muted-foreground">
                {t.dialog.createdHint}
              </p>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                {canNativeShare && (
                  <Button
                    variant="outline"
                    className="h-10 sm:h-9"
                    onClick={() => void shareUrlNative(created.url)}
                  >
                    <HugeiconsIcon
                      icon={Share08Icon}
                      strokeWidth={2}
                      data-icon="inline-start"
                      aria-hidden
                    />
                    {t.dialog.shareNative}
                  </Button>
                )}
                <Button variant="outline" className="h-10 sm:h-9" asChild>
                  <a
                    href={created.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <HugeiconsIcon
                      icon={LinkSquare02Icon}
                      strokeWidth={2}
                      data-icon="inline-start"
                      aria-hidden
                    />
                    {t.dialog.open}
                  </a>
                </Button>
                <Button
                  variant="ghost"
                  className="h-10 sm:h-9"
                  onClick={() => setCreated(null)}
                >
                  {t.dialog.another}
                </Button>
              </div>
            </section>
          ) : (
            <section
              aria-label={t.dialog.newLink}
              className="flex flex-col gap-4"
            >
              <h3 className="text-sm font-semibold">{t.dialog.newLink}</h3>
              {/* key: a fresh form for every image */}
              <ShareLinkForm
                key={itemId ?? "none"}
                variant="create"
                initial={{ mode: "public", allowDownload: true }}
                timeZone={timeZone}
                onSubmit={create}
              />
            </section>
          )}

          <Separator />

          <section
            aria-label={t.dialog.existing}
            className="flex flex-col gap-3"
          >
            <h3 className="text-sm font-semibold">{t.dialog.existing}</h3>
            {loadError ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm">
                <span className="text-destructive-strong">
                  {t.dialog.loadFailed}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="pointer-coarse:h-10"
                  onClick={() => {
                    setLoadError(false)
                    setLinks(null)
                    reload()
                  }}
                >
                  {t.dialog.retry}
                </Button>
              </div>
            ) : links === null ? (
              <div className="flex flex-col gap-2" aria-busy="true">
                <span className="sr-only">{t.dialog.loading}</span>
                <Skeleton className="h-14 w-full rounded-xl" />
                <Skeleton className="h-14 w-full rounded-xl" />
              </div>
            ) : links.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t.dialog.existingEmpty}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {links.map((l) => (
                  <li
                    key={l.id}
                    data-share-link-id={l.id}
                    className="flex items-center gap-2 rounded-xl border px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                        <ShareModeLabel mode={l.mode} />
                        <ShareStatusBadge status={l.status} />
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {expiryText(l, timeZone)} · {t.list.views(l.viewCount)}
                      </p>
                    </div>
                    {l.url && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="pointer-coarse:size-10"
                        aria-label={t.list.copy}
                        title={t.list.copy}
                        onClick={() => void copy(l.url!)}
                      >
                        <HugeiconsIcon
                          icon={Copy01Icon}
                          strokeWidth={2}
                          aria-hidden
                        />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="text-destructive-strong pointer-coarse:size-10"
                      aria-label={t.list.revoke}
                      title={t.list.revoke}
                      onClick={() => setRevokeId(l.id)}
                    >
                      <HugeiconsIcon
                        icon={Unlink04Icon}
                        strokeWidth={2}
                        aria-hidden
                      />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <Button
              variant="link"
              className="h-10 self-start px-0 sm:h-8"
              asChild
            >
              <Link href="/library/shares">
                {t.dialog.manageAll}
                <HugeiconsIcon
                  icon={ArrowRight01Icon}
                  strokeWidth={2}
                  data-icon="inline-end"
                  aria-hidden
                />
              </Link>
            </Button>
          </section>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={revokeId !== null}
        onOpenChange={(o) => !o && setRevokeId(null)}
        title={t.confirm.revokeTitle}
        description={t.confirm.revokeDescription}
        confirmLabel={t.confirm.revokeConfirm}
        destructive
        onConfirm={async () => {
          if (!revokeId) return false
          const done = await revoke(revokeId)
          if (done) setRevokeId(null)
          return done
        }}
      />
    </>
  )
}
