import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function AiAccountsLoading() {
  return (
    <div className="flex w-full flex-col" aria-busy="true">
      <div className="flex flex-col gap-4 pb-4 sm:flex-row sm:items-start sm:justify-between md:pb-5">
        <div className="space-y-2">
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-10 w-44 rounded-4xl md:h-9" />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Card key={i} className="gap-2 px-4 py-4">
            <div className="flex justify-between">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <Skeleton className="h-3.5 w-48" />
            <Skeleton className="h-3.5 w-24" />
          </Card>
        ))}
      </div>
    </div>
  )
}
