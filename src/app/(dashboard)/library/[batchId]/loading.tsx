import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function BatchLoading() {
  return (
    <div className="flex w-full flex-col gap-5" aria-busy="true">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-24" />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-10 w-48 rounded-4xl md:h-9" />
        </div>
      </div>
      <Card className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="space-y-1.5">
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </Card>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="aspect-square w-full rounded-2xl" />
        ))}
      </div>
    </div>
  )
}
