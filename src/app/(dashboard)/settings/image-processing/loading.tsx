import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function ImageProcessingLoading() {
  return (
    <div className="flex w-full max-w-3xl flex-col gap-5" aria-busy="true">
      <div className="space-y-2">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-14 w-full rounded-2xl" />
      {[2, 2].map((rows, i) => (
        <Card key={i} className="gap-4 p-6">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-72 max-w-full" />
          {Array.from({ length: rows }).map((_, j) => (
            <Skeleton key={j} className="h-10 w-full rounded-xl" />
          ))}
        </Card>
      ))}
      <Card className="gap-4 p-6">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-4 w-80 max-w-full" />
        <Skeleton className="h-14 w-full rounded-xl" />
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 8 }).map((_, j) => (
            <Skeleton key={j} className="h-10 w-28 rounded-full" />
          ))}
        </div>
      </Card>
      <Card className="gap-4 p-6">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-4 w-72 max-w-full" />
        <Skeleton className="h-10 w-full rounded-xl" />
      </Card>
      <Skeleton className="h-10 w-full self-end rounded-4xl sm:w-32" />
    </div>
  )
}
