// Loading skeletons of the Kho editors (mirror the real layouts: header, content panels, the inspector with its bar).
import { cn } from "cn"

import { PanelSkeleton } from "@/components/app/panel"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

function HeaderSkeleton({ action = false }: { action?: boolean }) {
  return (
    <div className="flex flex-col gap-4 pb-4 sm:flex-row sm:items-start sm:justify-between md:pb-5">
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      {action && <Skeleton className="h-10 w-44 rounded-4xl" />}
    </div>
  )
}

function InspectorSkeleton({
  sections,
  className,
}: {
  sections: number[]
  className?: string
}) {
  return (
    <Card className={cn("gap-0 p-0 lg:col-start-2 lg:row-start-1", className)}>
      {sections.map((rows, i) => (
        <div key={i} className={i > 0 ? "border-t" : undefined}>
          <div className="flex flex-col gap-1.5 border-b px-4 py-3 lg:px-5">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-3.5 w-56 max-w-full" />
          </div>
          <div className="flex flex-col gap-3 p-4 lg:p-5">
            {Array.from({ length: rows }).map((_, j) => (
              <Skeleton key={j} className="h-10 w-full rounded-xl" />
            ))}
          </div>
        </div>
      ))}
      <div className="flex gap-2 border-t px-4 py-4 lg:px-5">
        <Skeleton className="h-11 flex-1 rounded-4xl" />
        <Skeleton className="h-11 flex-[2] rounded-4xl" />
      </div>
    </Card>
  )
}

export function PromptTemplateFormSkeleton() {
  return (
    <div className="flex w-full flex-col" aria-busy="true">
      <HeaderSkeleton action />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-5 xl:grid-cols-[minmax(0,1fr)_24rem] 2xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_24rem]">
        <div className="flex flex-col gap-4 lg:col-start-1 lg:row-start-1 lg:gap-5">
          <PanelSkeleton rows={4} />
          <PanelSkeleton>
            <Skeleton className="h-52 w-full rounded-xl" />
          </PanelSkeleton>
        </div>
        <div className="flex flex-col gap-4 lg:col-start-1 lg:row-start-2 lg:gap-5 2xl:col-start-2 2xl:row-start-1">
          <PanelSkeleton rows={5} />
        </div>
        <InspectorSkeleton
          sections={[4, 2]}
          className="lg:row-span-2 2xl:col-start-3"
        />
      </div>
    </div>
  )
}

export function LogoEditorSkeleton() {
  return (
    <div className="flex w-full flex-col" aria-busy="true">
      <HeaderSkeleton />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Card className="gap-0 p-0">
          <div className="flex flex-col gap-1.5 border-b px-4 py-3 lg:px-5">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-3.5 w-72 max-w-full" />
          </div>
          <div className="flex h-[min(115vw,30rem)] items-center justify-center bg-muted/40 sm:h-[32rem] lg:h-[min(calc(100dvh-var(--app-topbar-offset,0px)-17rem),48rem)] lg:min-h-[26rem]">
            <Skeleton className="aspect-[4/5] h-[calc(100%-1.5rem)] rounded-lg" />
          </div>
          <div className="flex flex-wrap gap-2 border-t px-4 py-3 lg:px-5">
            <Skeleton className="h-9 w-44 rounded-4xl" />
            <Skeleton className="ml-auto h-9 w-32 rounded-4xl" />
          </div>
        </Card>
        <InspectorSkeleton sections={[2, 3]} />
      </div>
    </div>
  )
}
