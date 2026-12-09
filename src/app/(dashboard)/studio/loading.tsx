import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function StudioLoading() {
  return (
    <div className="flex w-full flex-col gap-5" aria-busy="true">
      <div className="space-y-2">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-10 w-full rounded-4xl sm:w-80" />
      <Card className="items-center gap-4 p-8 md:p-12">
        <Skeleton className="size-12 rounded-2xl" />
        <Skeleton className="h-5 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
        <Skeleton className="h-10 w-32 rounded-4xl" />
      </Card>
    </div>
  )
}
