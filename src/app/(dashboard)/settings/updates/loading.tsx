// Skeleton of /settings/updates: header + version / notes / history column, updater card on the side (wide screens).
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export default function UpdatesLoading() {
  return (
    <div
      className="@container flex w-full max-w-5xl flex-col gap-4 sm:gap-6"
      aria-busy="true"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-52" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-10 w-36 rounded-4xl md:h-9" />
      </div>
      <div className="grid gap-4 sm:gap-6 @3xl:grid-cols-3 @3xl:items-start">
        <div className="flex flex-col gap-4 sm:gap-6 @3xl:col-span-2">
          <Card className="gap-4 p-6">
            <Skeleton className="h-5 w-24" />
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex gap-6">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 w-20" />
              </div>
            ))}
          </Card>
          <Card className="gap-3 p-6">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-32 w-full rounded-xl" />
          </Card>
          <Card className="gap-3 p-6">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </Card>
        </div>
        <Card className="gap-3 p-6">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </Card>
      </div>
    </div>
  )
}
