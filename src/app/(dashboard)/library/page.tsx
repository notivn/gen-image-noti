// Thư viện (/library): batches newest first (product.md §4.4) as cards (Lưới) or rows (Danh sách, ?view=list) with
// filters in the URL (mode, status, owner scope, folder, tags, search by name / template / note) and keyset
// "Xem thêm" paging. "Thư mục" opens the shared folder manager. Empty library: one action to create the first batch.
import type { Metadata } from "next"
import Link from "next/link"
import {
  AiMagicIcon,
  Album01Icon,
  FilterRemoveIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { EmptyState, PageHeader } from "@/components/app"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { library as t } from "@/lib/i18n/vi/library"
import {
  hasActiveFilters,
  libraryFiltersQuery,
  LIBRARY_PAGE_SIZE,
  parseLibraryFilters,
  UNFILED_FOLDER,
} from "@/lib/schemas/library"
import {
  loadMoreBatchesAction,
  retryFailedAction,
} from "@/server/actions/library"
import {
  createFolderAction,
  deleteFolderAction,
  renameFolderAction,
} from "@/server/actions/library-organize"
import { requireUser } from "@/server/auth/session"
import { env } from "@/server/env"
import {
  listFolders,
  listTagSuggestions,
} from "@/server/services/batch-organize"
import {
  canSeeTeam,
  defaultScope,
  listBatchPage,
} from "@/server/services/library"

import { BatchList } from "./batch-list"
import { FoldersDialog } from "./folders-dialog"
import { LibraryFiltersBar } from "./library-filters"

export const metadata: Metadata = { title: t.metaTitle }

function NewBatchButton({ label }: { label: string }) {
  return (
    <Button variant="brand" className="h-10 md:h-9" asChild>
      <Link href="/studio">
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

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { user } = await requireUser()
  const parsed = parseLibraryFilters(await searchParams)
  const showScope = await canSeeTeam(user)
  // staff who may not see the team: "mine" is the only scope
  const scope = showScope ? (parsed.scope ?? defaultScope(user)) : "mine"
  const [folderList, tagOptions] = await Promise.all([
    listFolders(user, { scope }),
    listTagSuggestions(user),
  ])
  // a folder that no longer exists (deleted, old link) filters nothing
  const folder =
    parsed.folder === UNFILED_FOLDER ||
    folderList.folders.some((f) => f.id === parsed.folder)
      ? parsed.folder
      : undefined
  const filters = { ...parsed, scope, folder }
  const page = await listBatchPage(user, { filters, limit: LIBRARY_PAGE_SIZE })
  const libraryEmpty = page.items.length === 0 && !hasActiveFilters(filters)
  // the list keeps its loaded pages when only the view (Lưới / Danh sách) changes
  const queryKey = libraryFiltersQuery({ ...filters, view: undefined })
  const timeZone = env().APP_TIMEZONE

  // exactly one brand button: in the header, or in the empty state when the library is empty.
  // While the filters load a new list, the old one is dimmed (the bar marks itself data-filters-pending).
  return (
    <div className="flex w-full flex-col [&_[data-batch-results]]:transition-opacity [&:has([data-filters-pending])_[data-batch-results]]:opacity-60">
      <PageHeader
        title={t.title}
        description={t.description}
        actionsExtra={
          <FoldersDialog
            folders={folderList.folders}
            actions={{
              create: createFolderAction,
              rename: renameFolderAction,
              remove: deleteFolderAction,
            }}
          />
        }
        primaryAction={
          libraryEmpty ? undefined : <NewBatchButton label={t.newBatch} />
        }
      />
      {/* staff on "Của tôi" with nothing yet can still switch to "Cả đội" */}
      {(!libraryEmpty || (showScope && scope === "mine")) && (
        // no key: the bar must survive navigation (search focus + typed text)
        <LibraryFiltersBar
          filters={filters}
          scope={scope}
          showScope={showScope}
          folders={folderList.folders}
          unfiledCount={folderList.unfiledCount}
          tagOptions={tagOptions}
        />
      )}
      <div data-batch-results="">
        {libraryEmpty ? (
          <Card className="py-0">
            <EmptyState
              icon={Album01Icon}
              title={t.empty.title}
              description={t.empty.description}
              action={<NewBatchButton label={t.empty.action} />}
            />
          </Card>
        ) : page.items.length === 0 ? (
          <Card className="py-0">
            <EmptyState
              icon={FilterRemoveIcon}
              title={t.noResults.title}
              description={t.noResults.description}
              action={
                <Button variant="outline" className="h-10 md:h-9" asChild>
                  <Link
                    href={`/library${libraryFiltersQuery({ scope: parsed.scope, view: parsed.view })}`}
                  >
                    {t.noResults.action}
                  </Link>
                </Button>
              }
            />
          </Card>
        ) : (
          <BatchList
            key={`list${queryKey}`}
            initial={page}
            filters={filters}
            showOwner={scope === "all"}
            loadMore={loadMoreBatchesAction}
            retryFailed={retryFailedAction}
            view={filters.view}
            timeZone={timeZone}
          />
        )}
      </div>
    </div>
  )
}
