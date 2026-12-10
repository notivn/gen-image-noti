// Thư viện (/library): batches newest first (product.md §4.4) as flat tiles (Lưới) or rows (Danh sách, ?view=list) in
// one flat full-height workspace (filters strip / xl left column + results), with filters in the URL (mode, status,
// owner scope, folder, tags, search by name / template / note) and keyset
// "Xem thêm" paging. "Thư mục" opens the shared folder manager. Empty library: one action to create the first batch.
// "Chọn lô" selects several batches to delete them at once (batch-list.tsx, confirm by typing DELETE).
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
import { library as t } from "@/lib/i18n/vi/library"
import {
  hasActiveFilters,
  libraryFiltersQuery,
  LIBRARY_PAGE_SIZE,
  parseLibraryFilters,
  UNFILED_FOLDER,
} from "@/lib/schemas/library"
import {
  deleteBatchesAction,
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
import { RESULTS_HEADING_ID, ResultsToolbar } from "./results-toolbar"
import { LibraryViewToggle } from "./view-toggle"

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

  // staff on "Của tôi" with nothing yet can still switch to "Cả đội"
  const withFilters = !libraryEmpty || (showScope && scope === "mine")
  const viewToggle = <LibraryViewToggle filters={filters} />

  // exactly one brand button: in the header, or in the empty state when the library is empty.
  // While the filters load a new list, the old one is dimmed (the bar marks itself data-filters-pending).
  // One flat workspace that fills the screen height (md+: a single framed surface, no cards in cards): the filters
  // (a strip on top; xl+ the left column, full height) and the results (toolbar strip + batches). Phones: no frame.
  return (
    <div className="flex w-full flex-col md:flex-1 [&_[data-batch-results]]:transition-opacity [&:has([data-filters-pending])_[data-batch-results]]:opacity-60">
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
      {/* overflow-clip (not hidden): rounds the corners without breaking the sticky filter column / selection bar */}
      <div className="flex min-w-0 flex-1 flex-col md:overflow-clip md:rounded-2xl md:bg-card md:ring-1 md:ring-foreground/10 xl:flex-row">
        {withFilters && (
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
        <section
          data-batch-results=""
          aria-labelledby={RESULTS_HEADING_ID}
          className="flex min-w-0 flex-1 flex-col"
        >
          {libraryEmpty ? (
            <>
              <ResultsToolbar title={t.panel.title} />
              <div className="flex flex-1 flex-col justify-center max-md:rounded-2xl max-md:bg-card max-md:ring-1 max-md:ring-foreground/10">
                <EmptyState
                  icon={Album01Icon}
                  title={t.empty.title}
                  description={t.empty.description}
                  action={<NewBatchButton label={t.empty.action} />}
                />
              </div>
            </>
          ) : page.items.length === 0 ? (
            <>
              <ResultsToolbar title={t.panel.title} hint={t.panel.none}>
                {viewToggle}
              </ResultsToolbar>
              <div className="flex flex-1 flex-col justify-center">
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
              </div>
            </>
          ) : (
            <BatchList
              key={`list${queryKey}`}
              initial={page}
              filters={filters}
              showOwner={scope === "all"}
              loadMore={loadMoreBatchesAction}
              retryFailed={retryFailedAction}
              deleteBatches={deleteBatchesAction}
              view={filters.view}
              viewToggle={viewToggle}
              timeZone={timeZone}
            />
          )}
        </section>
      </div>
    </div>
  )
}
