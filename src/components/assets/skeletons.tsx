// Loading skeletons of the Kho pages (mirror the real layouts: header, cards, sticky save bar).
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

function CardSkeleton({
  lines = 2,
  tall = false,
}: {
  lines?: number
  tall?: boolean
}) {
  return (
    <Card className="gap-4 px-4 py-4 lg:px-5">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-4 w-72 max-w-full" />
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton
          key={i}
          className={tall && i === 0 ? "h-40 w-full" : "h-10 w-full"}
        />
      ))}
    </Card>
  )
}

export function PromptTemplateFormSkeleton() {
  return (
    <div className="flex w-full flex-col" aria-busy="true">
      <HeaderSkeleton action />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex flex-col gap-5">
          <CardSkeleton lines={3} />
          <CardSkeleton lines={1} tall />
          <CardSkeleton lines={4} />
        </div>
        <div className="flex flex-col gap-5">
          <CardSkeleton lines={4} />
          <CardSkeleton lines={3} />
        </div>
      </div>
    </div>
  )
}

export function LogoEditorSkeleton() {
  return (
    <div className="flex w-full flex-col" aria-busy="true">
      <HeaderSkeleton />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <CardSkeleton lines={2} />
          <Card className="gap-4 px-4 py-4 lg:px-5">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="aspect-square w-full max-w-80 self-center" />
          </Card>
          <CardSkeleton lines={3} />
        </div>
        <Card className="gap-4 px-4 py-4 lg:px-5">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="aspect-[4/5] w-full" />
        </Card>
      </div>
    </div>
  )
}
