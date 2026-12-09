// Skeleton of /studio: header, mode switch, form blocks (left) + summary card (right, lg) / sticky bar (phones).
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function StudioLoading() {
  return (
    <div className="flex w-full flex-col gap-4 md:gap-5" aria-busy="true">
      <div className="space-y-2">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-10 w-full rounded-2xl sm:w-80" />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-6">
        <div className="flex flex-col gap-4">
          <Card className="gap-4 p-4 lg:p-5">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-4 w-72 max-w-full" />
            <Skeleton className="h-40 w-full rounded-2xl" />
          </Card>
          <Card className="gap-4 p-4 lg:p-5">
            <Skeleton className="h-5 w-28" />
            <div className="flex gap-3 overflow-hidden">
              <Skeleton className="h-28 w-60 shrink-0 rounded-2xl sm:flex-1" />
              <Skeleton className="h-28 w-60 shrink-0 rounded-2xl sm:flex-1" />
            </div>
          </Card>
          <Card className="gap-4 p-4 lg:p-5">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-11 w-48 rounded-xl" />
            <Skeleton className="h-10 w-full max-w-md rounded-2xl" />
          </Card>
        </div>
        <Card className="hidden gap-4 p-5 lg:flex">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="aspect-[4/3] w-full rounded-xl" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-11 w-full rounded-4xl" />
        </Card>
        <Skeleton className="h-16 w-full rounded-2xl lg:hidden" />
      </div>
    </div>
  )
}
