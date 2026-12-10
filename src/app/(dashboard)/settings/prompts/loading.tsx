// Quản trị → Prompt mẫu skeleton (mirrors page.tsx + kho-layout.tsx): header, then the flat full-height workspace:
// filters (phones / md / lg: on top; xl+: the left column) and the results (toolbar strip + slot-style rows).
// (new/ and [id]/ have their own form skeletons.)
import { cn } from "cn"

import { KHO_PAGE_CLASS } from "@/components/assets/kho-layout"
import { Skeleton } from "@/components/ui/skeleton"

export default function PromptTemplatesLoading() {
  return (
    <div className={cn(KHO_PAGE_CLASS, "gap-4")} aria-busy="true">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-10 w-full rounded-4xl sm:w-44 md:h-9" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col md:overflow-clip md:rounded-2xl md:bg-card md:ring-1 md:ring-foreground/10 xl:min-h-0 xl:flex-row">
        <div className="flex flex-col gap-3 pb-4 md:border-b md:p-4 lg:px-5 xl:w-72 xl:shrink-0 xl:border-r xl:border-b-0 xl:p-0 2xl:w-80">
          <div className="hidden min-h-16 items-center border-b px-5 xl:flex">
            <Skeleton className="h-5 w-20" />
          </div>
          <div className="flex flex-col gap-3 xl:p-5">
            <Skeleton className="h-10 w-full rounded-4xl" />
            <Skeleton className="h-10 w-full rounded-4xl" />
            <Skeleton className="h-10 w-full rounded-4xl" />
            <div className="flex flex-wrap gap-1.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-20 rounded-full" />
              ))}
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col xl:min-h-0">
          <div className="flex items-center gap-3 pb-3 md:min-h-16 md:border-b md:px-4 md:py-2 lg:px-5">
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-3.5 w-72 max-w-full" />
            </div>
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <div className="@container flex-1 md:p-4 lg:p-5 xl:min-h-0 xl:overflow-hidden">
            <div className="grid grid-cols-1 gap-2 @3xl:grid-cols-2 @3xl:gap-3 @6xl:grid-cols-3 @min-[100rem]:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="flex items-center gap-3 rounded-xl border px-3 py-2.5"
                >
                  <Skeleton className="size-12 shrink-0 rounded-lg" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <Skeleton className="h-3 w-16" />
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-full" />
                  </div>
                  <Skeleton className="size-8 shrink-0 rounded-full" />
                  <Skeleton className="h-5 w-9 shrink-0 rounded-full" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
