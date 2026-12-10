// Layout of a Kho list tab (and Quản trị → Prompt mẫu), in the Thư viện workspace language (library/page.tsx):
// one flat surface (md+: a single framed card, no cards in cards) holding
//   - the filters: phones: search + chips above the list (no frame); md / lg: a strip across the top (border-b);
//     xl+: the left column (border-r) with a "Bộ lọc" header, a scrolling body and the footer ("Quản lý nhãn");
//   - the results: a toolbar strip (title, hint, count) and the list body.
// The page decides the height: md+ the workspace grows to the bottom of the screen; xl+ the page is exactly one
// viewport tall (see KHO_PAGE_CLASS) so the list body scrolls inside the surface, like the batch page.
// Without `filters` (Logo tab, empty tabs) the results take the whole surface.
import * as React from "react"
import { cn } from "cn"

import { PanelHeader } from "@/components/app/panel"
import { assets as t } from "@/lib/i18n/vi/assets"

/**
 * Page wrapper of a Kho-style page: phones normal flow; md+ fills the screen height; xl+ exactly one viewport tall
 * (topbar 4rem + main pt 1.5rem above, 1.5rem below: -mb-6 takes back half of main's 3rem bottom padding), with a
 * min height so a short window falls back to scrolling the page. Same numbers as /library/[batchId].
 */
export const KHO_PAGE_CLASS =
  "flex w-full flex-col md:flex-1 xl:-mb-6 xl:h-[calc(100dvh-var(--app-topbar-offset,0px)-2.5rem)] xl:min-h-[36rem] xl:flex-none"

/**
 * Photo grid of a Kho tab (and its skeleton). Phones: 2 columns. sm+: `auto-fill` with `minmax(<min>, 1fr)` (never
 * `auto-fit` / a capped max: the browser would count columns from the max and leave one giant column), so wide screens
 * get more columns. A few items (<= 4) use a larger min so they stay big. Flat tiles (p-2) sit in a -m-2 grid so their
 * content lines up with the toolbar. Classes are written out in full for Tailwind.
 */
const KHO_GRID =
  "-m-2 grid grid-cols-2 gap-x-1 gap-y-2 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] lg:gap-x-2 xl:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] 2xl:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]"
const KHO_GRID_FEW =
  "-m-2 grid grid-cols-2 gap-x-1 gap-y-2 sm:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] lg:gap-x-2 xl:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] 2xl:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]"

export function khoGridClass(count: number): string {
  return count <= 4 ? KHO_GRID_FEW : KHO_GRID
}

/** One flat tile of a Kho grid (no frame of its own, soft background on hover), like the Thư viện batch tiles. */
export const KHO_TILE_CLASS =
  "group/tile relative flex min-w-0 flex-col gap-2.5 rounded-2xl p-2 transition-colors hover:bg-muted/60"

export function KhoLayout({
  filters,
  filterFooter,
  title,
  hint,
  shown,
  total,
  children,
  bodyClassName,
  className,
}: {
  /** search + chips (omit for a tab without filters) */
  filters?: React.ReactNode
  /** under the filters (e.g. "Quản lý nhãn") */
  filterFooter?: React.ReactNode
  title: string
  hint?: React.ReactNode
  /** items after the filter / all items: the toolbar count */
  shown?: number
  total?: number
  children: React.ReactNode
  bodyClassName?: string
  className?: string
}) {
  const headingId = React.useId()
  return (
    // overflow-clip (not hidden): rounds the corners without creating a scroll container
    <div
      className={cn(
        "flex min-w-0 flex-1 flex-col md:overflow-clip md:rounded-2xl md:bg-card md:ring-1 md:ring-foreground/10 xl:min-h-0 xl:flex-row",
        className
      )}
    >
      {filters && (
        <div
          role="search"
          aria-label={t.filters.title}
          className="flex min-w-0 flex-col gap-3 pb-4 md:flex-row md:items-start md:gap-4 md:border-b md:p-4 lg:px-5 xl:w-72 xl:shrink-0 xl:flex-col xl:items-stretch xl:gap-0 xl:border-r xl:border-b-0 xl:p-0 2xl:w-80"
        >
          {/* same height as the results toolbar so both bottom lines meet */}
          <PanelHeader
            title={t.filters.title}
            className="hidden xl:flex xl:min-h-16 xl:items-center xl:py-2"
          />
          <div className="flex min-w-0 flex-col gap-3 md:flex-1 xl:min-h-0 xl:flex-1 xl:overflow-y-auto xl:overscroll-contain xl:p-5">
            {filters}
          </div>
          {filterFooter && (
            <div className="flex shrink-0 items-center gap-2 xl:border-t xl:px-5 xl:py-4 xl:[&>*]:w-full">
              {filterFooter}
            </div>
          )}
        </div>
      )}
      <section
        aria-labelledby={headingId}
        className="flex min-w-0 flex-1 flex-col xl:min-h-0"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pb-3 md:min-h-16 md:border-b md:px-4 md:py-2 lg:px-5">
          <div className="flex min-w-0 flex-1 basis-48 flex-col">
            <h2 id={headingId} className="text-base leading-6 font-semibold">
              {title}
            </h2>
            {hint && (
              <p className="text-[13px] leading-5 text-pretty text-muted-foreground">
                {hint}
              </p>
            )}
          </div>
          {total !== undefined && (
            <span
              className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums"
              aria-live="polite"
            >
              {t.shownOf(shown ?? total, total)}
            </span>
          )}
        </div>
        <div
          data-slot="kho-body"
          className={cn(
            "@container/kho flex flex-1 flex-col gap-4 pt-1 md:p-4 lg:p-5 xl:min-h-0 xl:overflow-y-auto xl:overscroll-contain",
            bodyClassName
          )}
        >
          {children}
        </div>
      </section>
    </div>
  )
}
