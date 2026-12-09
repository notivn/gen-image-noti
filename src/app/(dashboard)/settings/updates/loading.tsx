import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function UpdatesLoading() {
  return (
    <div className="flex w-full max-w-3xl flex-col gap-5" aria-busy="true">
      <div className="space-y-2">
        <Skeleton className="h-8 w-52" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Card className="gap-4 p-6">
        <Skeleton className="h-5 w-24" />
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="flex justify-between">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </Card>
      <Card className="items-center gap-4 p-8 md:p-12">
        <Skeleton className="size-12 rounded-2xl" />
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-4 w-80 max-w-full" />
        <Skeleton className="h-10 w-36 rounded-4xl" />
      </Card>
    </div>
  )
}
