// Skeleton of /library/[batchId]: header + actions, progress card with the details row, image grid.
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
      <Card className="gap-3 p-4 lg:p-5">
        <div className="flex justify-between">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-4 w-10" />
        </div>
        <Skeleton className="h-2 w-full rounded-full" />
        <Skeleton className="h-4 w-48" />
      </Card>
      <div className="flex items-center justify-between">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-9 w-24 rounded-4xl" />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 2xl:grid-cols-5">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="aspect-square w-full rounded-2xl" />
        ))}
      </div>
    </div>
  )
}
