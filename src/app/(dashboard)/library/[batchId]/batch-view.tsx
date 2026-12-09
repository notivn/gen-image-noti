"use client"
// Client view of one batch: header actions, live progress (polling), the image grid, the shared lightbox over every
// finished image, multi-select with a sticky action bar (zip / share / logo / delete), logo + version dialogs and
// the confirmations. Server actions come in as props (types.ts); after each mutation the page data is refreshed.
import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  AiMagicIcon,
  Cancel01Icon,
  CheckListIcon,
  Delete02Icon,
  Download04Icon,
  RefreshIcon,
  Share08Icon,
  Stamp01Icon,
  StopCircleIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import {
  ConfirmDialog,
  PageHeader,
  RelativeTime,
  StatusBadge,
  type PageHeaderAction,
} from "@/components/app"
import {
  countItems,
  isTerminalBatch,
  mediaDownloadUrl,
  mediaSrc,
  mergeItems,
  statusFromDetail,
  studioPrefillHref,
  zipUrl,
} from "@/components/library/batch-poll"
import {
  canShareFiles,
  shareImages,
  triggerDownload,
} from "@/components/library/share"
import { useBatchStatus } from "@/components/library/use-batch-status"
import { ImageLightbox, type LightboxImage } from "@/components/media"
import { Button } from "@/components/ui/button"
import type { ActionResult } from "@/lib/action-result"
import { library as t } from "@/lib/i18n/vi/library"

import { BatchSummary } from "./batch-summary"
import { ItemTile, type TileAction } from "./item-tile"
import { LogoDialog } from "./logo-dialog"
import type {
  BatchActions,
  BatchDetail,
  BatchItemView,
  LogoPresetOption,
} from "./types"
import { VersionsDialog } from "./versions-dialog"

type Confirm =
  | { kind: "cancel" }
  | { kind: "deleteBatch" }
  | { kind: "deleteItems"; ids: string[] }

function useCanShareFiles() {
  return React.useSyncExternalStore(
    () => () => {},
    () => canShareFiles(),
    () => false
  )
}

function downloadName(item: BatchItemView): string {
  return item.downloadName ?? `IMG_${String(item.idx + 1).padStart(2, "0")}.jpg`
}

export function BatchView({
  batch,
  presets,
  isAdmin,
  isOwner,
  actions,
}: {
  batch: BatchDetail
  presets: LogoPresetOption[]
  isAdmin: boolean
  isOwner: boolean
  actions: BatchActions
}) {
  const router = useRouter()
  const [refreshing, startRefresh] = React.useTransition()
  const refresh = React.useCallback(
    () => startRefresh(() => router.refresh()),
    [router]
  )

  const initial = React.useMemo(() => statusFromDetail(batch), [batch])
  const { data, stale } = useBatchStatus(initial, {
    onFinished: () => {
      toast.success(t.toast.batchFinished)
      refresh()
    },
  })
  const items = React.useMemo(
    () => mergeItems(batch.items, data),
    [batch.items, data]
  )
  const counts = countItems(items)
  const running = !isTerminalBatch(data.status)
  const doneItems = items.filter((i) => i.status === "done" && i.outputAssetId)
  const canShare = useCanShareFiles()
  const canManage = batch.canManage
  const aspect = batch.aspect.replace(":", " / ")

  // lightbox over every finished image (current version, full resolution)
  const [viewer, setViewer] = React.useState<number | null>(null)
  const slides: LightboxImage[] = doneItems.map((i) => ({
    src: mediaSrc(i.outputAssetId!),
    alt: t.batch.itemAlt(i.idx + 1),
    width: i.width ?? undefined,
    height: i.height ?? undefined,
    downloadUrl: mediaDownloadUrl(i.outputAssetId!),
    downloadFilename: downloadName(i),
  }))

  // selection
  const [selecting, setSelecting] = React.useState(false)
  const [selected, setSelected] = React.useState<Set<string>>(new Set())
  const selectedItems = doneItems.filter((i) => selected.has(i.id))
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const startSelect = (id?: string) => {
    setSelecting(true)
    setSelected(new Set(id ? [id] : []))
  }
  const endSelect = () => {
    setSelecting(false)
    setSelected(new Set())
  }
  React.useEffect(() => {
    if (!selecting) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") endSelect()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [selecting])

  // dialogs
  const [logoFor, setLogoFor] = React.useState<BatchItemView[] | null>(null)
  const [versionsFor, setVersionsFor] = React.useState<string | null>(null)
  const [confirm, setConfirm] = React.useState<Confirm | null>(null)
  const [retrying, setRetrying] = React.useState<Set<string>>(new Set())

  /** Run an action, toast its result, refresh the page data on success. */
  async function run<T>(
    p: Promise<ActionResult<T>>,
    onOk?: (data: T) => void
  ): Promise<boolean> {
    try {
      const res = await p
      if (!res.ok) {
        toast.error(res.error)
        return false
      }
      if (res.message) toast.success(res.message)
      onOk?.(res.data)
      refresh()
      return true
    } catch {
      toast.error(t.errors.renderFailed)
      return false
    }
  }

  const retryOne = async (id: string) => {
    setRetrying((s) => new Set(s).add(id))
    await run(actions.retryItems({ itemIds: [id] }))
    setRetrying((s) => {
      const next = new Set(s)
      next.delete(id)
      return next
    })
  }

  const download = (list: BatchItemView[]) => {
    if (list.length === 0) {
      toast.info(t.toast.nothingToDownload)
      return
    }
    if (list.length === 1) {
      const one = list[0]!
      triggerDownload(mediaDownloadUrl(one.outputAssetId!), downloadName(one))
    } else {
      triggerDownload(
        zipUrl(
          batch.id,
          list.map((i) => i.id)
        )
      )
    }
    toast.success(t.toast.downloadStarted)
  }

  const share = async (list: BatchItemView[]) => {
    const outcome = await shareImages(
      list.map((i) => ({
        url: mediaSrc(i.outputAssetId!),
        name: downloadName(i),
      }))
    )
    if (outcome === "retry") toast.info(t.toast.shareRetry)
    else if (outcome === "unsupported") {
      toast.info(t.toast.shareFailed)
      download(list)
    }
  }

  const onTileAction = (item: BatchItemView, action: TileAction) => {
    switch (action) {
      case "share":
        void share([item])
        break
      case "logo":
        setLogoFor([item])
        break
      case "removeLogo":
        void run(actions.removeLogo({ itemIds: [item.id] }))
        break
      case "versions":
        setVersionsFor(item.id)
        break
      case "delete":
        setConfirm({ kind: "deleteItems", ids: [item.id] })
        break
    }
  }

  const title = batch.templateName ?? t.card.untitled
  const secondary: PageHeaderAction[] = []
  if (canManage && counts.failed > 0)
    secondary.push({
      label: t.actions.retryFailed(counts.failed),
      icon: RefreshIcon,
      onSelect: () => void run(actions.retryFailed({ batchId: batch.id })),
    })
  if (canManage && running)
    secondary.push({
      label: t.actions.cancel,
      icon: StopCircleIcon,
      onSelect: () => setConfirm({ kind: "cancel" }),
    })
  if (canManage)
    secondary.push({
      label: t.actions.delete,
      icon: Delete02Icon,
      destructive: true,
      onSelect: () => setConfirm({ kind: "deleteBatch" }),
    })

  const versionsItem = versionsFor
    ? (items.find((i) => i.id === versionsFor) ?? null)
    : null

  return (
    <div className="flex w-full flex-col gap-4 md:gap-5" aria-busy={refreshing}>
      <PageHeader
        className="pb-0"
        backHref="/library"
        backLabel={t.batch.back}
        title={title}
        titleMeta={<StatusBadge kind="batch" status={data.status} />}
        description={
          <span className="flex flex-wrap items-center gap-x-1.5">
            <span>{t.modes[batch.mode]}</span>
            <span aria-hidden>·</span>
            <RelativeTime value={batch.createdAt} />
            {!isOwner && batch.ownerName && (
              <>
                <span aria-hidden>·</span>
                <span>{t.card.by(batch.ownerName)}</span>
              </>
            )}
          </span>
        }
        actionsExtra={
          doneItems.length > 0 ? (
            <Button
              variant="outline"
              className="max-sm:flex-1"
              onClick={() => download(doneItems)}
            >
              <HugeiconsIcon
                icon={Download04Icon}
                strokeWidth={2}
                data-icon="inline-start"
                aria-hidden
              />
              {t.actions.downloadAllCount(doneItems.length)}
            </Button>
          ) : undefined
        }
        secondaryActions={secondary}
        primaryAction={
          <Button variant="brand" className="h-10 md:h-9" asChild>
            <Link href={studioPrefillHref(batch)}>
              <HugeiconsIcon
                icon={AiMagicIcon}
                strokeWidth={2}
                data-icon="inline-start"
                aria-hidden
              />
              {t.actions.recreate}
            </Link>
          </Button>
        }
      />

      <BatchSummary
        batch={batch}
        counts={counts}
        running={running}
        stale={stale}
        isOwner={isOwner}
      />

      <section
        aria-labelledby="batch-items-title"
        className="flex flex-col gap-3"
      >
        <div className="flex min-h-10 items-center justify-between gap-3">
          <h2 id="batch-items-title" className="text-base font-semibold">
            {t.batch.itemsLabel}{" "}
            <span className="font-normal text-muted-foreground tabular-nums">
              ({items.length})
            </span>
          </h2>
          {doneItems.length > 0 &&
            (selecting ? (
              <Button
                variant="ghost"
                onClick={endSelect}
                className="pointer-coarse:h-10"
              >
                {t.selection.done}
              </Button>
            ) : (
              <Button
                variant="ghost"
                onClick={() => startSelect()}
                className="pointer-coarse:h-10"
              >
                <HugeiconsIcon
                  icon={CheckListIcon}
                  strokeWidth={2}
                  data-icon="inline-start"
                  aria-hidden
                />
                {t.actions.select}
              </Button>
            ))}
        </div>
        {doneItems.length > 1 && !selecting && (
          <p className="text-[13px] leading-5 text-muted-foreground pointer-fine:hidden">
            {t.selection.hintLongPress}
          </p>
        )}
        <ul
          aria-label={t.batch.itemsLabel}
          className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 2xl:grid-cols-5"
        >
          {items.map((item) => (
            <ItemTile
              key={item.id}
              item={item}
              aspect={aspect}
              selecting={selecting}
              selected={selected.has(item.id)}
              canManage={canManage}
              canLogo={canManage}
              canShare={canShare}
              retrying={retrying.has(item.id)}
              onOpen={() =>
                setViewer(doneItems.findIndex((d) => d.id === item.id))
              }
              onToggle={() => toggle(item.id)}
              onStartSelect={() => startSelect(item.id)}
              onRetry={() => void retryOne(item.id)}
              onAction={(a) => onTileAction(item, a)}
            />
          ))}
        </ul>
      </section>

      {selecting && (
        <div
          role="toolbar"
          aria-label={t.selection.label}
          className="glass-strong sticky bottom-[calc(var(--app-bottom-offset)+0.5rem)] z-30 flex flex-col gap-2 rounded-2xl p-2 shadow-lg ring-1 ring-foreground/10 sm:flex-row sm:items-center sm:justify-between sm:p-3"
        >
          <div className="flex items-center justify-between gap-2 px-2 sm:justify-start">
            <p className="text-sm font-medium tabular-nums" aria-live="polite">
              {selected.size > 0
                ? t.selection.count(selectedItems.length)
                : t.selection.none}
            </p>
            <Button
              variant="link"
              size="sm"
              className="h-10 px-2 sm:h-8"
              onClick={() =>
                setSelected(
                  selectedItems.length === doneItems.length
                    ? new Set()
                    : new Set(doneItems.map((i) => i.id))
                )
              }
            >
              {selectedItems.length === doneItems.length
                ? t.selection.clear
                : t.selection.selectAll}
            </Button>
          </div>
          <div className="grid auto-cols-fr grid-flow-col gap-1 sm:flex sm:items-center sm:gap-2">
            <BarButton
              icon={Download04Icon}
              label={t.selection.download}
              disabled={selectedItems.length === 0}
              onClick={() => download(selectedItems)}
            />
            {canShare && (
              <BarButton
                icon={Share08Icon}
                label={t.selection.share}
                disabled={selectedItems.length === 0}
                onClick={() => void share(selectedItems)}
              />
            )}
            {canManage && (
              <BarButton
                icon={Stamp01Icon}
                label={t.selection.logo}
                disabled={selectedItems.length === 0}
                onClick={() => setLogoFor(selectedItems)}
              />
            )}
            {canManage && (
              <BarButton
                icon={Delete02Icon}
                label={t.selection.delete}
                destructive
                disabled={selectedItems.length === 0}
                onClick={() =>
                  setConfirm({
                    kind: "deleteItems",
                    ids: selectedItems.map((i) => i.id),
                  })
                }
              />
            )}
            <BarButton
              icon={Cancel01Icon}
              label={t.selection.done}
              onClick={endSelect}
            />
          </div>
        </div>
      )}

      {viewer !== null && viewer >= 0 && (
        <ImageLightbox
          images={slides}
          index={viewer}
          open
          onClose={() => setViewer(null)}
          onIndexChange={setViewer}
        />
      )}

      {logoFor && (
        <LogoDialog
          open
          onOpenChange={(o) => !o && setLogoFor(null)}
          items={logoFor}
          presets={presets}
          isAdmin={isAdmin}
          onApply={(presetId, override) =>
            run(
              actions.applyLogo({
                itemIds: logoFor.map((i) => i.id),
                presetId,
                ...(override ? { override } : {}),
              }),
              () => endSelect()
            )
          }
        />
      )}

      <VersionsDialog
        item={versionsItem}
        onOpenChange={(o) => !o && setVersionsFor(null)}
        onSelect={(itemId, version) =>
          run(actions.selectVersion({ itemId, version }))
        }
      />

      <ConfirmDialog
        open={confirm?.kind === "cancel"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t.confirm.cancelTitle}
        description={t.confirm.cancelDescription}
        confirmLabel={t.confirm.cancelConfirm}
        cancelLabel={t.confirm.cancelKeep}
        destructive
        onConfirm={() => run(actions.cancel({ batchId: batch.id }))}
      />
      <ConfirmDialog
        open={confirm?.kind === "deleteBatch"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t.confirm.deleteBatchTitle}
        description={
          <>
            {t.confirm.deleteBatchDescription(counts.done)}
            {running && <> {t.confirm.deleteBatchRunning}</>}
          </>
        }
        confirmLabel={t.confirm.deleteBatchConfirm}
        destructive
        onConfirm={async () => {
          const res = await actions.deleteBatch({ batchId: batch.id })
          if (!res.ok) {
            toast.error(res.error)
            return false
          }
          toast.success(res.message ?? t.toast.batchDeleted)
          router.replace("/library")
          return true
        }}
      />
      <ConfirmDialog
        open={confirm?.kind === "deleteItems"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t.confirm.deleteItemsTitle(
          confirm?.kind === "deleteItems" ? confirm.ids.length : 1
        )}
        description={t.confirm.deleteItemsDescription}
        confirmLabel={t.confirm.deleteItemsConfirm}
        destructive
        onConfirm={async () => {
          if (confirm?.kind !== "deleteItems") return false
          const res = await actions.deleteItems({ itemIds: confirm.ids })
          if (!res.ok) {
            toast.error(res.error)
            return false
          }
          toast.success(res.message ?? t.toast.itemsDeleted(confirm.ids.length))
          endSelect()
          if (res.data.batchDeleted) router.replace("/library")
          else refresh()
          return true
        }}
      />
    </div>
  )
}

function BarButton({
  icon,
  label,
  onClick,
  disabled,
  destructive,
}: {
  icon: typeof Download04Icon
  label: string
  onClick: () => void
  disabled?: boolean
  destructive?: boolean
}) {
  return (
    <Button
      variant={destructive ? "destructive" : "ghost"}
      onClick={onClick}
      disabled={disabled}
      className="h-14 flex-col gap-1 rounded-2xl px-2 text-xs sm:h-9 sm:flex-row sm:gap-1.5 sm:rounded-4xl sm:px-3 sm:text-sm"
    >
      <HugeiconsIcon
        icon={icon}
        strokeWidth={2}
        className="size-5 sm:size-4"
        aria-hidden
      />
      {label}
    </Button>
  )
}
