// Skeleton of /library (mirrors page.tsx): header (Thư mục + Tạo ảnh mới), then the flat full-height workspace:
// filters (phones: search + "Lọc" + status chips; md / lg: a strip on top; xl+: the left column) and the results
// (toolbar strip + flat tiles).
import { Skeleton } from "@/components/ui/skeleton"

export default function LibraryLoading() {
  return (
    <div className="flex w-full flex-col md:flex-1" aria-busy="true">
      <div className="flex flex-col gap-4 pb-4 sm:flex-row sm:items-start sm:justify-between md:pb-5">
        <div className="space-y-2">
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Skeleton className="h-10 w-full rounded-4xl sm:w-28 md:h-9" />
          <Skeleton className="h-10 w-full rounded-4xl sm:w-36 md:h-9" />
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col md:overflow-clip md:rounded-2xl md:bg-card md:ring-1 md:ring-foreground/10 xl:flex-row">
        {/* filters: phones / md / lg */}
        <div className="flex flex-col gap-3 pb-4 md:border-b md:p-4 lg:flex-row lg:items-center lg:px-5 xl:hidden">
          <div className="flex gap-2">
            <Skeleton className="h-10 flex-1 rounded-4xl lg:w-72 lg:flex-none" />
            <Skeleton className="h-10 w-20 rounded-4xl md:hidden" />
          </div>
          <Skeleton className="h-10 w-full max-w-md rounded-2xl" />
          <Skeleton className="hidden h-10 w-80 rounded-4xl md:block" />
        </div>
        {/* filters: xl+ left column */}
        <div className="hidden w-72 shrink-0 flex-col border-r xl:flex 2xl:w-80">
          <div className="flex min-h-16 items-center border-b px-5">
            <Skeleton className="h-5 w-20" />
          </div>
          <div className="flex flex-col gap-5 p-5">
            <Skeleton className="h-10 w-full rounded-4xl" />
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-1.5">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-10 w-full rounded-2xl" />
              </div>
            ))}
          </div>
        </div>
        {/* results */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-3 pb-3 md:min-h-16 md:border-b md:px-4 md:py-2 lg:px-5">
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-3.5 w-40" />
            </div>
            <Skeleton className="h-9 w-40 rounded-2xl" />
          </div>
          <div className="md:p-4 lg:p-5">
            <div className="@container -m-2">
              <div className="grid grid-cols-1 gap-x-1 gap-y-2 lg:gap-x-2 @md:grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4 @6xl:grid-cols-5 @min-[86rem]:grid-cols-6 @min-[100rem]:grid-cols-7 @min-[116rem]:grid-cols-8">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="flex flex-col gap-2.5 p-2">
                    <Skeleton className="aspect-square w-full rounded-xl" />
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3.5 w-1/2" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
