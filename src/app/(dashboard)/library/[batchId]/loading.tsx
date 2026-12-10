// Skeleton of /library/[batchId] (mirrors page.tsx + batch-view.tsx): header + actions, then (lg+) a full-height
// workspace: the image panel left and the inspector (progress, details, action bar) right, both as tall as the screen;
// phones: progress card, images, action bar.
import { PanelSkeleton } from "@/components/app/panel"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

import { ITEM_GRID } from "./types"

export default function BatchLoading() {
  return (
    <div
      className="flex w-full flex-col gap-4 md:gap-5 lg:-mb-6 lg:h-[calc(100dvh-var(--app-topbar-offset,0px)-2.5rem)] lg:min-h-[36rem]"
      aria-busy="true"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-2">
          <Skeleton className="mt-1 size-8 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-8 w-56" />
            <Skeleton className="h-4 w-40" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2 max-sm:w-full">
          <Skeleton className="h-10 flex-1 rounded-4xl sm:w-36 sm:flex-none md:h-9" />
          <Skeleton className="h-10 w-24 rounded-4xl md:h-9" />
        </div>
      </div>
      <div className="flex flex-col gap-4 lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[minmax(0,1fr)] lg:gap-5 2xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Card className="gap-0 p-0 lg:col-start-2 lg:row-start-1 lg:min-h-0">
          <div className="flex flex-col gap-1.5 border-b px-4 py-3 lg:px-5">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-3.5 w-36" />
          </div>
          <div className="flex flex-col gap-3 p-4 lg:p-5">
            <Skeleton className="h-2 w-full rounded-full" />
            <Skeleton className="h-4 w-40" />
          </div>
          <div className="flex flex-col gap-3 border-t p-4 lg:p-5">
            <Skeleton className="h-4 w-24" />
            <div className="grid grid-cols-2 gap-3 max-lg:hidden">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-full" />
              ))}
            </div>
            <Skeleton className="size-24 rounded-xl max-lg:hidden" />
          </div>
          <div className="mt-auto flex flex-col gap-3 border-t px-4 py-4 max-lg:hidden lg:px-5">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-11 w-full rounded-4xl" />
          </div>
        </Card>
        <PanelSkeleton
          className="lg:col-start-1 lg:row-start-1 lg:min-h-0"
          bodyClassName="p-3 sm:p-4 lg:min-h-0 lg:flex-1 lg:overflow-hidden lg:p-5"
        >
          <div className={ITEM_GRID}>
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="aspect-[4/5] w-full rounded-2xl" />
            ))}
          </div>
        </PanelSkeleton>
      </div>
    </div>
  )
}
