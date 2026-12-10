// Skeleton of /studio: header, mode switch, then the editor layout: canvas | "Thành phần" + "Mô tả" | settings panel
// (xl: 3 columns; lg: canvas over column 2 on the left, settings on the right; phones: one column).
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function StudioLoading() {
  return (
    <div
      className="flex w-full flex-col gap-4 md:gap-5 xl:flex-1"
      aria-busy="true"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-10 w-full rounded-2xl sm:w-80" />
      </div>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-5 xl:min-h-[36rem] xl:flex-1 xl:grid-cols-[minmax(0,1.35fr)_minmax(17rem,1fr)_19rem] xl:items-stretch 2xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,1fr)_minmax(20rem,0.8fr)]">
        <Card className="gap-0 overflow-hidden p-0 lg:col-start-1 lg:row-start-1">
          <div className="flex flex-col gap-2 border-b px-4 py-3 lg:px-5">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <div className="flex p-3 lg:p-4 xl:flex-1">
            <Skeleton className="h-[min(80vw,22rem)] w-full rounded-2xl sm:h-[24rem] lg:h-[min(50dvh,28rem)] xl:h-auto" />
          </div>
        </Card>
        <div className="flex flex-col gap-4 lg:col-start-1 lg:row-start-2 xl:col-start-2 xl:row-start-1">
          <Card className="gap-3 p-4 lg:p-5">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-[4.5rem] w-full rounded-xl" />
            <Skeleton className="h-[4.5rem] w-full rounded-xl" />
          </Card>
          <Card className="gap-4 p-4 lg:p-5 xl:flex-1">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-20 w-full rounded-xl xl:flex-1" />
          </Card>
        </div>
        <Card className="gap-4 p-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:p-5 xl:col-start-3 xl:row-span-1">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-11 w-44 rounded-xl" />
          <Skeleton className="h-9 w-full max-w-64 rounded-xl" />
          <Skeleton className="h-10 w-full rounded-2xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-11 w-full rounded-4xl" />
        </Card>
      </div>
    </div>
  )
}
