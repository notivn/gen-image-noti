// Lô ảnh (/library/[batchId]) - product.md §4.4: batch facts + live progress + image grid (lightbox, multi-select,
// zip download, Web Share on phones, share links ("Tạo link chia sẻ"), logo versions, retry / cancel / delete, "Sửa thông tin lô": name, folder, tags,
// "Tạo thêm ảnh": more images in this batch, the prompt may be edited).
// The server renders the current state;
// the client view polls GET /api/batches/[id]/status while the batch runs.
import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { library as t } from "@/lib/i18n/vi/library"
import {
  cancelBatchAction,
  deleteBatchAction,
  deleteItemsAction,
  removeLogoAction,
  retryFailedAction,
  retryItemsAction,
  selectVersionAction,
} from "@/server/actions/library"
import { applyLogoAction } from "@/server/actions/library-logo"
import {
  createShareLinkAction,
  deleteShareLinkAction,
  listItemShareLinksAction,
  revokeShareLinkAction,
  updateShareLinkAction,
} from "@/server/actions/share-links"
import {
  createFolderAction,
  updateBatchInfoAction,
} from "@/server/actions/library-organize"
import { requireUser } from "@/server/auth/session"
import { env, isGatewayFake } from "@/server/env"
import {
  listFolders,
  listTagSuggestions,
} from "@/server/services/batch-organize"
import {
  editRetryItemAction,
  extendBatchAction,
} from "@/server/actions/generation"
import { getBatchDetail, listExtendTemplates } from "@/server/services/library"
import { listLogoPresetOptions } from "@/server/services/output-versions"

import { FakeModeNotice } from "@/components/app/fake-mode-notice"

import { BatchView } from "./batch-view"

export const metadata: Metadata = { title: t.batch.metaTitle }

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function BatchPage({
  params,
}: {
  params: Promise<{ batchId: string }>
}) {
  const { user } = await requireUser()
  const { batchId } = await params
  if (!UUID_RE.test(batchId)) notFound()
  const batch = await getBatchDetail(user, batchId.toLowerCase())
  if (!batch) notFound()
  const [presets, folderList, tagSuggestions, templates] = batch.canManage
    ? await Promise.all([
        listLogoPresetOptions(),
        listFolders(user, { scope: "all" }),
        listTagSuggestions(user),
        listExtendTemplates(user, batch.mode, [
          batch.templateId,
          batch.nextPrompt.templateId,
        ]),
      ])
    : [[], null, [], []]
  // lg+: exactly one viewport tall (topbar 4rem + main pt 1.5rem above, 1.5rem gap below: -mb-6 takes back half of
  // main's 3rem bottom padding), so the images panel and the inspector fill the screen and scroll inside; a short
  // window (min-h) falls back to scrolling the page. Phones / tablets: normal page flow.
  return (
    <div className="flex w-full flex-col gap-4 lg:-mb-6 lg:h-[calc(100dvh-var(--app-topbar-offset,0px)-2.5rem)] lg:min-h-[36rem]">
      {isGatewayFake() && <FakeModeNotice />}
      <BatchView
        batch={batch}
        presets={presets}
        isAdmin={user.role === "admin"}
        isOwner={batch.ownerId === user.id}
        timeZone={env().APP_TIMEZONE}
        folders={
          folderList?.folders.map((f) => ({ id: f.id, name: f.name })) ?? []
        }
        tagSuggestions={tagSuggestions}
        templates={templates}
        actions={{
          retryItems: retryItemsAction,
          retryFailed: retryFailedAction,
          cancel: cancelBatchAction,
          deleteBatch: deleteBatchAction,
          deleteItems: deleteItemsAction,
          applyLogo: applyLogoAction,
          removeLogo: removeLogoAction,
          selectVersion: selectVersionAction,
          updateInfo: updateBatchInfoAction,
          createFolder: createFolderAction,
          extend: extendBatchAction,
          editRetryItem: editRetryItemAction,
        }}
        shareActions={{
          create: createShareLinkAction,
          update: updateShareLinkAction,
          revoke: revokeShareLinkAction,
          remove: deleteShareLinkAction,
          listForItem: listItemShareLinksAction,
        }}
      />
    </div>
  )
}
