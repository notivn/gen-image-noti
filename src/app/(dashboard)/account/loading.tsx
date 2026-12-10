// Mirrors /account: lg main column (profile, sessions, activity) + side column (2FA, password); xl three columns
// (profile + sessions | activity | 2FA + password). Every card a Panel with a header strip.
import { PanelSkeleton } from "@/components/app/panel"
import { Skeleton } from "@/components/ui/skeleton"

function Rows({ n, tall }: { n: number; tall?: boolean }) {
  return Array.from({ length: n }).map((_, i) => (
    <Skeleton
      key={i}
      className={tall ? "h-16 w-full rounded-xl" : "h-10 w-full rounded-xl"}
    />
  ))
}

export default function AccountLoading() {
  return (
    <div className="flex w-full flex-col" aria-busy="true">
      <div className="space-y-2 pb-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_24rem]">
        <div className="flex flex-col gap-4 lg:col-start-1 lg:row-start-1 lg:gap-5">
          <PanelSkeleton>
            <Rows n={1} tall />
            <Rows n={1} />
          </PanelSkeleton>
          <PanelSkeleton>
            <Rows n={2} tall />
          </PanelSkeleton>
        </div>
        <PanelSkeleton
          rows={6}
          className="lg:col-start-1 lg:row-start-2 xl:col-start-2 xl:row-start-1"
        />
        <div className="flex flex-col gap-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:gap-5 xl:col-start-3 xl:row-span-1">
          <PanelSkeleton rows={1} />
          <PanelSkeleton rows={3} />
        </div>
      </div>
    </div>
  )
}
