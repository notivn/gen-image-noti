// Skeleton of /library: header (Thư mục + Tạo ảnh mới), filter bar (search, status chips, mode + scope, folder + tags +
// view) and the batch card grid.
import { Skeleton } from "@/components/ui/skeleton"

export default function LibraryLoading() {
  return (
    <div className="flex w-full flex-col" aria-busy="true">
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
      <div className="flex flex-col gap-3 pb-4 lg:flex-row lg:items-center">
        <Skeleton className="h-10 w-full rounded-4xl lg:w-72" />
        <Skeleton className="h-10 w-full max-w-md rounded-2xl" />
        <Skeleton className="h-10 w-full rounded-4xl lg:w-60" />
        <Skeleton className="h-10 w-full rounded-4xl lg:w-96" />
      </div>
      <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex flex-col gap-3 rounded-3xl border p-3">
            <Skeleton className="aspect-square w-full rounded-2xl" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3.5 w-1/2" />
          </div>
        ))}
      </div>
    </div>
  )
}
