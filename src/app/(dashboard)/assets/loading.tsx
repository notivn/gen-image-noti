// Kho skeleton: header + tabs + the photo-card grid (characters / logos) the page shows first.
import { Skeleton } from "@/components/ui/skeleton"

export default function AssetsLoading() {
  return (
    <div className="flex w-full flex-col gap-4" aria-busy="true">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-10 w-40 rounded-4xl" />
      </div>
      <div className="flex gap-4 border-b pb-2">
        <Skeleton className="h-6 w-24" />
        <Skeleton className="h-6 w-16" />
        <Skeleton className="h-6 w-28" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-2xl border p-2">
            <Skeleton className="aspect-square w-full rounded-xl" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-8 w-full rounded-4xl" />
          </div>
        ))}
      </div>
    </div>
  )
}
