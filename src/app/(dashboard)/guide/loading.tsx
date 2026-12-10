// Hướng dẫn skeleton (mirrors page.tsx): header, then the steps column and the sticky progress column on lg+; on
// phones the progress card comes first.
import { PanelSkeleton } from "@/components/app/panel"
import { Skeleton } from "@/components/ui/skeleton"

function StepSkeleton() {
  return (
    <PanelSkeleton bodyClassName="gap-4">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] xl:gap-8">
        <div className="flex flex-col gap-2.5">
          <Skeleton className="h-4 w-20" />
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </div>
        <div className="flex flex-col gap-2.5">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    </PanelSkeleton>
  )
}

export default function GuideLoading() {
  return (
    <div className="flex w-full flex-col gap-4 md:gap-5" aria-busy="true">
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5 2xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
          <StepSkeleton />
          <StepSkeleton />
          <StepSkeleton />
        </div>
        <PanelSkeleton className="max-lg:-order-1" rows={0}>
          <Skeleton className="h-2 w-full rounded-full" />
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-2.5">
              <Skeleton className="size-5 rounded-full" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3 w-28" />
              </div>
            </div>
          ))}
        </PanelSkeleton>
      </div>
    </div>
  )
}
