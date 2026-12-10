// Skeleton of /library/shares (mirrors page.tsx): header + brand button, then the flat workspace with the toolbar
// strip (title + status filter) and link rows (thumbnail, title, meta, actions; lg+: mode / views columns).
import { Skeleton } from "@/components/ui/skeleton"

export default function ShareLinksLoading() {
  return (
    <div className="flex w-full flex-col md:flex-1" aria-busy="true">
      <div className="flex flex-col gap-4 pb-4 sm:flex-row sm:items-start sm:justify-between md:pb-5">
        <div className="space-y-2">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-10 w-full rounded-4xl sm:w-44 md:h-9" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col md:overflow-clip md:rounded-2xl md:bg-card md:ring-1 md:ring-foreground/10">
        <div className="flex flex-wrap items-center gap-3 pb-3 md:min-h-16 md:border-b md:px-4 md:py-2 lg:px-5">
          <div className="flex flex-1 basis-40 flex-col gap-1.5">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-3.5 w-16" />
          </div>
          <Skeleton className="h-10 w-full rounded-2xl sm:w-96" />
        </div>
        <div className="flex flex-col divide-y">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="flex items-start gap-3 py-3 md:px-4 lg:grid lg:grid-cols-[minmax(0,1fr)_13rem_12rem_auto] lg:items-center lg:gap-4 lg:px-5"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3 lg:items-center">
                <Skeleton className="size-14 shrink-0 rounded-xl" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3.5 w-1/2" />
                </div>
              </div>
              <Skeleton className="hidden h-8 w-40 lg:block" />
              <Skeleton className="hidden h-8 w-32 lg:block" />
              <Skeleton className="size-10 shrink-0 rounded-4xl sm:h-8 sm:w-28" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
