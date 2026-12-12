"use client"
// Client view of one batch: header actions, live progress (polling), the image grid, the shared lightbox over every
// finished image (with an action bar: download / logo / recreate / delete), multi-select with a sticky action bar
// (zip / share / logo / delete), logo + version dialogs, "Tạo link chia sẻ" (share-link dialog, components/share-links), "Sửa thông tin lô" (name / folder / tags) and the confirmations. Server actions come in as props
// (types.ts); after each mutation the page data is refreshed.
// The one brand button follows the batch state: running -> "Tạo ảnh mới" (the batch keeps running in the
// background), failed images -> "Thử lại N ảnh lỗi" (in place, same numbers) with an outline "Tạo tiếp" beside it,
// otherwise "Tạo tiếp" (more images in this batch with another count / ratio / template / text, extend-dialog.tsx;
// "Tạo lại với cài đặt này" for viewers who cannot manage the batch). Each failed image also has "Thử lại" and
// "Sửa" (the same dialog for that one image, made again in place). Layout of Tạo ảnh: the images in a panel on the
// left, a sticky inspector on the right (progress + details) whose footer bar holds that brand button (a glass bar
// stuck to the bottom on phones).
import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  AiMagicIcon,
  Cancel01Icon,
  CheckListIcon,
  Delete02Icon,
  Download04Icon,
  Link04Icon,
  PencilEdit02Icon,
  RefreshIcon,
  Share08Icon,
  Stamp01Icon,
  StopCircleIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"
import { toast } from "sonner"

import {
  ConfirmDialog,
  PageHeader,
  RelativeTime,
  StatusBadge,
  type PageHeaderAction,
} from "@/components/app"
import { InspectorBar, Panel } from "@/components/app/panel"
import {
  batchAspects,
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
import { SelectionBarButton } from "@/components/library/selection-bar-button"
import { ShareLinkDialog } from "@/components/share-links/share-link-dialog"
import type {
  ShareLinkActions,
  ShareTarget,
} from "@/components/share-links/types"
import { useBatchStatus } from "@/components/library/use-batch-status"
import {
  ImageLightbox,
  type LightboxAction,
  type LightboxImage,
} from "@/components/media"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { ActionResult } from "@/lib/action-result"
import { batchTitle } from "@/lib/batch-title"
import { common } from "@/lib/i18n/vi/common"
import { library as t } from "@/lib/i18n/vi/library"
import { shareLinks as tShare } from "@/lib/i18n/vi/share-links"

import { BatchInfoDialog } from "./batch-info-dialog"
import { BatchSummary } from "./batch-summary"
import { ExtendDialog, type PromptDialogTarget } from "./extend-dialog"
import { ItemTile, type TileAction } from "./item-tile"
import { LogoDialog } from "./logo-dialog"
import {
  itemGridClass,
  type BatchActions,
  type BatchDetail,
  type BatchItemView,
  type BatchStatusPayload,
  type ExtendTemplateOption,
  type FolderOption,
  type LogoPresetOption,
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

/** Toast when the batch reaches a terminal state, worded by that state. */
function finishedToast(data: BatchStatusPayload) {
  switch (data.status) {
    case "done":
      toast.success(t.toast.batchFinished)
      break
    case "partial":
      toast.warning(t.toast.batchPartial(data.failedCount))
      break
    case "failed":
      toast.error(t.toast.batchFailed)
      break
    case "cancelled":
      toast.info(t.toast.batchCancelled)
      break
  }
}

/** Brand button of the inspector bar (same size as Tạo ảnh "Tạo N ảnh"). */
const BRAND_CLASS = "h-11 shrink-0 px-5 lg:flex-1"

/** Icon-led brand link (Studio). */
function BrandLink({ href, label }: { href: string; label: string }) {
  return (
    <Button variant="brand" className={BRAND_CLASS} asChild>
      <Link href={href}>
        <HugeiconsIcon
          icon={AiMagicIcon}
          strokeWidth={2}
          data-icon="inline-start"
          aria-hidden
        />
        {label}
      </Link>
    </Button>
  )
}

export function BatchView({
  batch,
  presets,
  isAdmin,
  isOwner,
  timeZone,
  folders,
  tagSuggestions,
  templates,
  actions,
  shareActions,
}: {
  batch: BatchDetail
  presets: LogoPresetOption[]
  isAdmin: boolean
  isOwner: boolean
  /** APP_TIMEZONE, for absolute date-times */
  timeZone: string
  /** shared folders ("Sửa thông tin lô", managers only) */
  folders: FolderOption[]
  /** existing tags the viewer can see (managers only) */
  tagSuggestions: string[]
  /** "Tạo thêm ảnh" template choices (managers only) */
  templates: ExtendTemplateOption[]
  actions: BatchActions
  /** "Tạo link chia sẻ" (managers only) */
  shareActions: ShareLinkActions
}) {
  const router = useRouter()
  const [refreshing, startRefresh] = React.useTransition()
  const refresh = React.useCallback(
    () => startRefresh(() => router.refresh()),
    [router]
  )

  // the user cancelled the batch here: the terminal "cancelled" needs no second toast
  const ownCancel = React.useRef(false)
  const initial = React.useMemo(() => statusFromDetail(batch), [batch])
  const { data, stale, lost } = useBatchStatus(initial, {
    onFinished: (final) => {
      if (!(ownCancel.current && final.status === "cancelled"))
        finishedToast(final)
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
  const failedItems = items.filter((i) => i.status === "failed")
  const canShare = useCanShareFiles()
  const canManage = batch.canManage
  const title = batchTitle(batch)
  const recreateHref = studioPrefillHref({ id: batch.id, count: batch.count })

  // lightbox over every finished image (current version, full resolution). The viewed ITEM is the state: while
  // the batch runs, images finishing before it shift the indexes.
  const [viewerId, setViewerId] = React.useState<string | null>(null)
  const viewerIndex = viewerId
    ? doneItems.findIndex((d) => d.id === viewerId)
    : -1
  const slides: LightboxImage[] = doneItems.map((i) => ({
    src: mediaSrc(i.outputAssetId!),
    alt: t.batch.slideAlt(i.idx + 1, items.length, title),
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

  // dialogs: the data stays while a dialog animates out (no flicker of its title / content)
  const [logoFor, setLogoFor] = React.useState<BatchItemView[] | null>(null)
  const [versionsFor, setVersionsFor] = React.useState<string | null>(null)
  const [versionsOpen, setVersionsOpen] = React.useState(false)
  const [infoOpen, setInfoOpen] = React.useState(false)
  const [extendOpen, setExtendOpen] = React.useState(false)
  // "Tạo tiếp" or "Sửa và tạo lại" one image (the target stays while the dialog animates out)
  const [promptTarget, setPromptTarget] = React.useState<PromptDialogTarget>({
    kind: "extend",
  })
  const openExtend = () => {
    setPromptTarget({ kind: "extend" })
    setExtendOpen(true)
  }
  const openEditItem = (item: BatchItemView) => {
    setPromptTarget({
      kind: "item",
      itemId: item.id,
      n: item.idx + 1,
      prompt: item.prompt ?? {
        ...batch.nextPrompt,
        aspect: item.aspect ?? batch.aspect,
      },
    })
    setExtendOpen(true)
  }
  // share dialog: the target stays while the dialog animates out
  const [shareFor, setShareFor] = React.useState<ShareTarget | null>(null)
  const [shareOpen, setShareOpen] = React.useState(false)
  const openShareLink = (item: BatchItemView) => {
    setShareFor({ itemId: item.id, n: item.idx + 1 })
    setShareOpen(true)
  }
  const [confirm, setConfirm] = React.useState<Confirm | null>(null)
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const ask = (c: Confirm) => {
    setConfirm(c)
    setConfirmOpen(true)
  }
  const [retrying, setRetrying] = React.useState<Set<string>>(new Set())
  const [retryingAll, setRetryingAll] = React.useState(false)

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
      toast.error(common.networkError)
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

  /** "Thử lại N ảnh lỗi": every failed image back to the queue, in place (same numbers). */
  const retryFailed = async () => {
    if (retryingAll || failedItems.length === 0) return
    setRetryingAll(true)
    await run(actions.retryFailed({ batchId: batch.id }))
    setRetryingAll(false)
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
      case "shareLink":
        openShareLink(item)
        break
      case "logo":
        setLogoFor([item])
        break
      case "removeLogo":
        void run(actions.removeLogo({ itemIds: [item.id] }))
        break
      case "versions":
        setVersionsFor(item.id)
        setVersionsOpen(true)
        break
      case "delete":
        ask({ kind: "deleteItems", ids: [item.id] })
        break
    }
  }

  // action bar of the lightbox: the tile menu's main actions for the image on screen
  const viewerActions = (index: number): LightboxAction[] => {
    const item = doneItems[index]
    if (!item) return []
    const list: LightboxAction[] = [
      {
        key: "download",
        label: t.viewer.download,
        icon: Download04Icon,
        closes: false,
        onSelect: () => download([item]),
      },
    ]
    if (canManage)
      list.push({
        key: "shareLink",
        label: tShare.item.viewer,
        icon: Link04Icon,
        onSelect: () => openShareLink(item),
      })
    if (canManage)
      list.push({
        key: "logo",
        label: item.hasLogo ? t.viewer.changeLogo : t.viewer.logo,
        icon: Stamp01Icon,
        onSelect: () => setLogoFor([item]),
      })
    list.push({
      key: "recreate",
      label: t.viewer.recreate,
      icon: AiMagicIcon,
      onSelect: () => router.push(recreateHref),
    })
    if (canManage)
      list.push({
        key: "delete",
        label: t.viewer.delete,
        icon: Delete02Icon,
        destructive: true,
        onSelect: () => ask({ kind: "deleteItems", ids: [item.id] }),
      })
    return list
  }

  // ---- header: exactly one brand button, chosen by the batch state ----
  let primaryAction: React.ReactNode
  const secondary: PageHeaderAction[] = []
  const extendItem: PageHeaderAction = {
    label: t.actions.extend,
    icon: AiMagicIcon,
    onSelect: openExtend,
  }
  if (running) {
    primaryAction = <BrandLink href="/studio" label={t.actions.newBatch} />
    if (canManage) secondary.push(extendItem)
    if (canManage && counts.failed > 0)
      secondary.push({
        label: t.actions.retryFailed(counts.failed),
        icon: RefreshIcon,
        onSelect: () => void run(actions.retryFailed({ batchId: batch.id })),
      })
    secondary.push({
      label: t.actions.recreate,
      icon: AiMagicIcon,
      href: recreateHref,
    })
  } else if (canManage && failedItems.length > 0) {
    primaryAction = (
      <>
        {/* "Tạo tiếp" stays one tap away next to the retry (phones: icon only, the bar is narrow) */}
        <Button
          variant="outline"
          className="h-11 shrink-0 bg-card max-sm:w-11 max-sm:px-0 sm:px-4 lg:flex-1"
          onClick={openExtend}
          aria-label={t.actions.extend}
        >
          <HugeiconsIcon
            icon={AiMagicIcon}
            strokeWidth={2}
            data-icon="inline-start"
            aria-hidden
          />
          <span className="max-sm:sr-only">{t.actions.extend}</span>
        </Button>
        <Button
          variant="brand"
          className={BRAND_CLASS}
          onClick={() => void retryFailed()}
          disabled={retryingAll}
        >
          {retryingAll ? (
            <Spinner aria-hidden />
          ) : (
            <HugeiconsIcon
              icon={RefreshIcon}
              strokeWidth={2}
              data-icon="inline-start"
              aria-hidden
            />
          )}
          {t.actions.retryFailed(failedItems.length)}
        </Button>
      </>
    )
    secondary.push({
      label: t.actions.recreate,
      icon: AiMagicIcon,
      href: recreateHref,
    })
  } else if (canManage) {
    primaryAction = (
      <Button variant="brand" className={BRAND_CLASS} onClick={openExtend}>
        <HugeiconsIcon
          icon={AiMagicIcon}
          strokeWidth={2}
          data-icon="inline-start"
          aria-hidden
        />
        {t.actions.extend}
      </Button>
    )
    secondary.push({
      label: t.actions.recreate,
      icon: AiMagicIcon,
      href: recreateHref,
    })
  } else {
    primaryAction = <BrandLink href={recreateHref} label={t.actions.recreate} />
  }
  if (canManage)
    secondary.push({
      label: t.edit.action,
      icon: PencilEdit02Icon,
      onSelect: () => setInfoOpen(true),
    })
  if (canManage)
    secondary.push({
      label: t.actions.delete,
      icon: Delete02Icon,
      destructive: true,
      onSelect: () => ask({ kind: "deleteBatch" }),
    })

  const actionsExtra =
    doneItems.length > 0 || (canManage && running) ? (
      <>
        {canManage && running && (
          <Button
            variant="outline"
            className="max-sm:flex-1"
            onClick={() => ask({ kind: "cancel" })}
          >
            <HugeiconsIcon
              icon={StopCircleIcon}
              strokeWidth={2}
              data-icon="inline-start"
              aria-hidden
            />
            {t.actions.cancel}
          </Button>
        )}
        {doneItems.length > 0 && (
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
        )}
      </>
    ) : undefined

  const versionsItem = versionsFor
    ? (items.find((i) => i.id === versionsFor) ?? null)
    : null

  return (
    <div
      className="flex w-full flex-col gap-4 md:gap-5 lg:min-h-0 lg:flex-1"
      aria-busy={refreshing}
    >
      <PageHeader
        // phones: a smaller title that fits one line more often; up to lg the actions go under the title so a
        // long template name is not squeezed into a narrow column
        className="pb-0 [&_h1]:text-pretty max-sm:[&_h1]:text-xl max-sm:[&_h1]:leading-7 max-lg:[&>div]:flex-col max-lg:[&>div]:items-stretch max-lg:[&>div>div:last-child]:justify-start"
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
        actionsExtra={actionsExtra}
        secondaryActions={secondary}
      />

      {/* phones: progress card, images, then the action bar stuck to the bottom (order-last). lg+: a full-height
        workspace (page.tsx sets the height): images panel left (its body scrolls), inspector right filling the
        height (body scrolls, the bar is its footer), same columns as Tạo ảnh */}
      <div className="flex flex-col gap-4 lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[minmax(0,1fr)] lg:gap-5 2xl:grid-cols-[minmax(0,1fr)_24rem]">
        <aside
          aria-label={t.batch.inspectorLabel}
          className="max-lg:contents lg:col-start-2 lg:row-start-1 lg:flex lg:min-h-0 lg:min-w-0 lg:flex-col"
        >
          <BatchSummary
            className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:rounded-b-none"
            batch={batch}
            items={items}
            counts={counts}
            running={running}
            stale={stale}
            lost={lost}
            isOwner={isOwner}
            timeZone={timeZone}
            onEditInfo={canManage ? () => setInfoOpen(true) : undefined}
          />
          <InspectorBar
            // phones: after the images (sticky to the bottom), hidden while the selection bar takes that place
            className={cn("max-lg:order-last", selecting && "max-lg:hidden")}
          >
            <div className="min-w-0 flex-1 lg:basis-full">
              <p className="truncate text-sm font-semibold tabular-nums">
                {t.batch.barSummary(
                  batch.count,
                  batchAspects(batch.aspect, items),
                  t.providers[batch.providerPref]
                )}
              </p>
              {/* not live: the progress card already announces the batch state */}
              <p className="truncate text-xs text-muted-foreground tabular-nums">
                {running
                  ? t.batch.progress(counts.finished, counts.total)
                  : t.batch.barDone(counts.done, counts.total)}
              </p>
            </div>
            {primaryAction}
          </InspectorBar>
        </aside>

        <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1 lg:min-h-0">
          <Panel
            id="batch-items"
            // lg+: fills the column; the header strip stays, the body scrolls (many images)
            className="lg:min-h-0 lg:flex-1"
            title={
              <>
                {t.batch.itemsLabel}{" "}
                <span className="font-normal text-muted-foreground tabular-nums">
                  ({items.length})
                </span>
              </>
            }
            hint={doneItems.length > 0 ? t.batch.itemsHint : t.batch.pending}
            aside={
              doneItems.length > 0 &&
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
              ))
            }
            bodyClassName="gap-3 p-3 sm:p-4 lg:overflow-y-auto lg:overscroll-contain lg:p-5"
          >
            {doneItems.length > 1 && !selecting && (
              <p className="text-[13px] leading-5 text-muted-foreground pointer-fine:hidden">
                {t.selection.hintLongPress}
              </p>
            )}
            <ul
              aria-label={t.batch.itemsLabel}
              // auto-fill by a min tile width (larger for <= 4 images): many images pack several columns
              className={itemGridClass(items.length)}
            >
              {items.map((item) => (
                <ItemTile
                  key={item.id}
                  item={item}
                  aspect={(item.aspect ?? batch.aspect).replace(":", " / ")}
                  selecting={selecting}
                  selected={selected.has(item.id)}
                  canManage={canManage}
                  canLogo={canManage}
                  canShare={canShare}
                  retrying={retrying.has(item.id)}
                  onOpen={() => setViewerId(item.id)}
                  onToggle={() => toggle(item.id)}
                  onStartSelect={() => startSelect(item.id)}
                  onRetry={() => void retryOne(item.id)}
                  onEdit={() => openEditItem(item)}
                  onAction={(a) => onTileAction(item, a)}
                />
              ))}
            </ul>
          </Panel>

          {selecting && (
            <div
              role="toolbar"
              aria-label={t.selection.label}
              // phones: stuck to the bottom of the screen; lg+: under the images panel (which shrinks to make room)
              className="glass-strong sticky bottom-[calc(var(--app-bottom-offset,0px)+0.5rem)] z-30 flex shrink-0 flex-col gap-2 rounded-2xl p-2 shadow-lg ring-1 ring-foreground/10 sm:flex-row sm:items-center sm:justify-between sm:p-3"
            >
              <div className="flex items-center justify-between gap-2 px-2 sm:justify-start">
                <p
                  className="text-sm font-medium tabular-nums"
                  aria-live="polite"
                >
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
                <SelectionBarButton
                  icon={Download04Icon}
                  label={t.selection.download}
                  disabled={selectedItems.length === 0}
                  onClick={() => download(selectedItems)}
                />
                {canShare && (
                  <SelectionBarButton
                    icon={Share08Icon}
                    label={t.selection.share}
                    disabled={selectedItems.length === 0}
                    onClick={() => void share(selectedItems)}
                  />
                )}
                {canManage && (
                  <SelectionBarButton
                    icon={Stamp01Icon}
                    label={t.selection.logo}
                    disabled={selectedItems.length === 0}
                    onClick={() => setLogoFor(selectedItems)}
                  />
                )}
                {canManage && (
                  <SelectionBarButton
                    icon={Delete02Icon}
                    label={t.selection.delete}
                    destructive
                    disabled={selectedItems.length === 0}
                    onClick={() =>
                      ask({
                        kind: "deleteItems",
                        ids: selectedItems.map((i) => i.id),
                      })
                    }
                  />
                )}
                <SelectionBarButton
                  icon={Cancel01Icon}
                  label={t.selection.done}
                  onClick={endSelect}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {viewerIndex >= 0 && (
        <ImageLightbox
          images={slides}
          index={viewerIndex}
          open
          onClose={() => setViewerId(null)}
          onIndexChange={(i) => {
            const id = doneItems[i]?.id
            if (id) setViewerId(id)
          }}
          actions={viewerActions}
          returnFocus={(i) => {
            const id = doneItems[i]?.id
            return id
              ? document.querySelector<HTMLElement>(
                  `[data-item-id="${id}"] [data-tile-open]`
                )
              : null
          }}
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

      {canManage && (
        <BatchInfoDialog
          batch={batch}
          folders={folders}
          tagSuggestions={tagSuggestions}
          open={infoOpen}
          onOpenChange={setInfoOpen}
          actions={actions}
        />
      )}

      {canManage && (
        <ExtendDialog
          batch={batch}
          total={items.length}
          templates={templates}
          target={promptTarget}
          open={extendOpen}
          onOpenChange={setExtendOpen}
          actions={actions}
        />
      )}

      {canManage && (
        <ShareLinkDialog
          target={shareFor}
          open={shareOpen && !!shareFor}
          onOpenChange={setShareOpen}
          actions={shareActions}
          timeZone={timeZone}
        />
      )}

      <VersionsDialog
        item={versionsItem}
        open={versionsOpen && !!versionsItem}
        onOpenChange={setVersionsOpen}
        onSelect={(itemId, version) =>
          run(actions.selectVersion({ itemId, version }))
        }
      />

      <ConfirmDialog
        open={confirmOpen && confirm?.kind === "cancel"}
        onOpenChange={setConfirmOpen}
        title={t.confirm.cancelTitle}
        description={t.confirm.cancelDescription}
        confirmLabel={t.confirm.cancelConfirm}
        cancelLabel={t.confirm.cancelKeep}
        destructive
        onConfirm={async () => {
          ownCancel.current = true
          const ok = await run(actions.cancel({ batchId: batch.id }))
          if (!ok) ownCancel.current = false
          return ok
        }}
      />
      <ConfirmDialog
        open={confirmOpen && confirm?.kind === "deleteBatch"}
        onOpenChange={setConfirmOpen}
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
          try {
            const res = await actions.deleteBatch({ batchId: batch.id })
            if (!res.ok) {
              toast.error(res.error)
              return false
            }
            toast.success(res.message ?? t.toast.batchDeleted)
            router.replace("/library")
            return true
          } catch {
            toast.error(common.networkError)
            return false
          }
        }}
      />
      <ConfirmDialog
        open={confirmOpen && confirm?.kind === "deleteItems"}
        onOpenChange={setConfirmOpen}
        title={t.confirm.deleteItemsTitle(
          confirm?.kind === "deleteItems" ? confirm.ids.length : 1
        )}
        description={t.confirm.deleteItemsDescription}
        confirmLabel={t.confirm.deleteItemsConfirm}
        destructive
        onConfirm={async () => {
          if (confirm?.kind !== "deleteItems") return false
          try {
            const res = await actions.deleteItems({ itemIds: confirm.ids })
            if (!res.ok) {
              toast.error(res.error)
              return false
            }
            toast.success(
              res.message ?? t.toast.itemsDeleted(confirm.ids.length)
            )
            endSelect()
            if (res.data.batchDeleted) router.replace("/library")
            else refresh()
            return true
          } catch {
            toast.error(common.networkError)
            return false
          }
        }}
      />
    </div>
  )
}
