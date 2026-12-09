// Skeleton of /library/[batchId]: header + actions, then (lg+) image grid left and the summary card right.
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function BatchLoading() {
  return (
    <div className="flex w-full flex-col gap-4 md:gap-5" aria-busy="true">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-2">
          <Skeleton className="mt-1 size-8 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-8 w-56" />
            <Skeleton className="h-4 w-40" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2 max-sm:w-full">
          <Skeleton className="h-10 flex-1 rounded-4xl sm:w-32 sm:flex-none md:h-9" />
          <Skeleton className="h-10 w-24 rounded-4xl md:h-9" />
          <Skeleton className="h-10 w-full rounded-4xl sm:w-52 md:h-9" />
        </div>
      </div>
      <div className="flex flex-col gap-4 md:gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-6">
        <Card className="gap-3 p-4 lg:col-start-2 lg:row-start-1 lg:p-5">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-4 w-48" />
          <div className="grid grid-cols-2 gap-3 max-lg:hidden">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
          <Skeleton className="size-24 rounded-xl max-lg:hidden" />
        </Card>
        <div className="flex min-w-0 flex-col gap-3 lg:col-start-1 lg:row-start-1">
          <div className="flex items-center justify-between">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-9 w-24 rounded-4xl" />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] sm:gap-3 xl:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] 2xl:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="aspect-[4/5] w-full rounded-2xl" />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
