// Mirrors the page: panels in 1 (lg) / 2 (xl) columns + the "Tóm tắt" inspector on the right.
import { PanelSkeleton } from "@/components/app/panel"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function ImageProcessingLoading() {
  return (
    <div className="flex w-full flex-col gap-5" aria-busy="true">
      <div className="space-y-2">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_22rem]">
        <div className="flex flex-col gap-4 lg:col-start-1 lg:gap-5">
          <PanelSkeleton rows={2} />
          <PanelSkeleton rows={3} />
        </div>
        <div className="flex flex-col gap-4 lg:col-start-1 lg:gap-5 xl:col-start-2 xl:row-start-1">
          <PanelSkeleton>
            <Skeleton className="h-14 w-full rounded-xl" />
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: 8 }).map((_, j) => (
                <Skeleton key={j} className="h-10 w-28 rounded-full" />
              ))}
            </div>
          </PanelSkeleton>
          <PanelSkeleton rows={1} />
        </div>
        <Card className="gap-0 p-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 xl:col-start-3">
          <div className="flex flex-col gap-1.5 border-b px-4 py-3 lg:px-5">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-3.5 w-48" />
          </div>
          <div className="flex flex-col gap-3 p-4 lg:p-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-4 w-full" />
            ))}
          </div>
          <div className="flex justify-end gap-2 border-t px-4 py-4 lg:px-5">
            <Skeleton className="h-11 w-28 rounded-4xl" />
            <Skeleton className="h-11 w-28 rounded-4xl" />
          </div>
        </Card>
      </div>
    </div>
  )
}
