// Kho skeleton (mirrors page.tsx + kho-layout.tsx): header + tabs, then the flat full-height workspace: filters
// (phones: search + chips; md / lg: a strip on top; xl+: the left column) and the results (toolbar strip + flat
// photo tiles, characters first).
import { cn } from "cn"

import { KHO_PAGE_CLASS, khoGridClass } from "@/components/assets/kho-layout"
import { Skeleton } from "@/components/ui/skeleton"

export default function AssetsLoading() {
  return (
    <div className={cn(KHO_PAGE_CLASS, "gap-4")} aria-busy="true">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-10 w-full rounded-4xl sm:w-40 md:h-9" />
      </div>
      <div className="flex gap-4 border-b pb-3">
        <Skeleton className="h-6 w-24" />
        <Skeleton className="h-6 w-20" />
        <Skeleton className="h-6 w-16" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col md:overflow-clip md:rounded-2xl md:bg-card md:ring-1 md:ring-foreground/10 xl:min-h-0 xl:flex-row">
        {/* filters: phones / md / lg */}
        <div className="flex flex-col gap-3 pb-4 md:flex-row md:items-start md:gap-4 md:border-b md:p-4 lg:px-5 xl:hidden">
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <Skeleton className="h-10 w-full rounded-4xl" />
            <div className="flex gap-1.5 overflow-hidden">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-20 shrink-0 rounded-full" />
              ))}
            </div>
          </div>
          <Skeleton className="h-10 w-36 rounded-4xl md:h-9" />
        </div>
        {/* filters: xl+ left column */}
        <div className="hidden w-72 shrink-0 flex-col border-r xl:flex 2xl:w-80">
          <div className="flex min-h-16 items-center border-b px-5">
            <Skeleton className="h-5 w-20" />
          </div>
          <div className="flex flex-1 flex-col gap-3 p-5">
            <Skeleton className="h-10 w-full rounded-4xl" />
            <div className="flex flex-wrap gap-1.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-20 rounded-full" />
              ))}
            </div>
          </div>
          <div className="border-t px-5 py-4">
            <Skeleton className="h-9 w-full rounded-4xl" />
          </div>
        </div>
        {/* results */}
        <div className="flex min-w-0 flex-1 flex-col xl:min-h-0">
          <div className="flex items-center gap-3 pb-3 md:min-h-16 md:border-b md:px-4 md:py-2 lg:px-5">
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-3.5 w-72 max-w-full" />
            </div>
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <div className="flex-1 pt-1 md:p-4 lg:p-5 xl:min-h-0 xl:overflow-hidden">
            <div className={khoGridClass(12)}>
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="flex flex-col gap-2.5 p-2">
                  <Skeleton className="aspect-square w-full rounded-xl" />
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-8 w-full rounded-4xl" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
