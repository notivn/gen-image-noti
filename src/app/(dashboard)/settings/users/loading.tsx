// Mirrors /settings/users: the list panel (header strip + rows) and, from xl, the summary panel on the right.
import { PanelSkeleton } from "@/components/app/panel"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function UsersLoading() {
  return (
    <div className="flex w-full flex-col" aria-busy="true">
      <div className="flex flex-col gap-4 pb-4 sm:flex-row sm:items-start sm:justify-between md:pb-5">
        <div className="space-y-2">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-44 rounded-4xl" />
      </div>
      <div className="flex flex-col gap-4 lg:gap-5 xl:grid xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start 2xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Card className="min-w-0 gap-0 p-0">
          <div className="flex flex-col gap-1.5 border-b px-4 py-3 lg:px-5">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-3.5 w-80 max-w-full" />
          </div>
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center gap-3 border-b px-4 py-3 last:border-b-0"
            >
              <Skeleton className="size-9 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3.5 w-56 max-w-full" />
              </div>
              <Skeleton className="hidden h-5 w-20 rounded-full sm:block" />
              <Skeleton className="hidden h-5 w-16 rounded-full md:block" />
            </div>
          ))}
        </Card>
        <PanelSkeleton>
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </PanelSkeleton>
      </div>
    </div>
  )
}
