// Tổng quan skeleton (mirrors page.tsx): header, then the main column (today's numbers, recent batches) and the right
// column (quick start, AI accounts) on lg+; one column on phones.
import { PanelSkeleton } from "@/components/app/panel"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

function HeaderStrip({ wide }: { wide?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5 border-b px-4 py-3 lg:px-5">
      <Skeleton className="h-5 w-28" />
      {wide && <Skeleton className="h-3.5 w-56 max-w-full" />}
    </div>
  )
}

export default function OverviewLoading() {
  return (
    <div
      className="flex w-full flex-col gap-4 md:gap-5 lg:flex-1"
      aria-busy="true"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-10 w-40 rounded-4xl" />
      </div>
      <div className="flex flex-col gap-4 lg:grid lg:flex-1 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-stretch lg:gap-5 2xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
          <Card className="gap-0 p-0">
            <HeaderStrip />
            <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="flex flex-col gap-2 bg-card px-4 py-3 lg:px-5"
                >
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-8 w-12" />
                </div>
              ))}
            </div>
          </Card>
          <Card className="gap-0 p-0 lg:flex-1">
            <HeaderStrip wide />
            <div className="@container p-4 lg:p-5">
              <div className="grid grid-cols-1 gap-3 lg:gap-4 @md:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="flex flex-col gap-3 rounded-2xl border p-3"
                  >
                    <Skeleton className="aspect-square w-full rounded-xl" />
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3.5 w-1/2" />
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
          <PanelSkeleton>
            {Array.from({ length: 2 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center gap-3 rounded-xl border px-3 py-2.5"
              >
                <Skeleton className="size-12 rounded-lg" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3.5 w-44 max-w-full" />
                </div>
              </div>
            ))}
          </PanelSkeleton>
          <PanelSkeleton rows={3} className="lg:flex-1" />
        </div>
      </div>
    </div>
  )
}
