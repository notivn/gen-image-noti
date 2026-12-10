// Skeleton of /settings/updates: header, Phiên bản + ghi chú | Lịch sử (xl) and the "Bộ cập nhật" column on the right.
import { PanelSkeleton } from "@/components/app/panel"
import { Skeleton } from "@/components/ui/skeleton"

export default function UpdatesLoading() {
  return (
    <div className="flex w-full flex-col gap-4 md:gap-5" aria-busy="true">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-52" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-10 w-36 rounded-4xl md:h-9" />
      </div>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_22rem]">
        <div className="flex flex-col gap-4 lg:col-start-1 lg:row-start-1 lg:gap-5">
          <PanelSkeleton>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex justify-between gap-6">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 w-20" />
              </div>
            ))}
          </PanelSkeleton>
        </div>
        <div className="flex flex-col gap-4 lg:col-start-1 lg:row-start-2 lg:gap-5 xl:col-start-2 xl:row-start-1">
          <PanelSkeleton>
            <Skeleton className="h-28 w-full rounded-xl" />
          </PanelSkeleton>
        </div>
        <PanelSkeleton className="lg:col-start-2 lg:row-span-2 lg:row-start-1 xl:col-start-3">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-4 w-3/4" />
        </PanelSkeleton>
      </div>
    </div>
  )
}
