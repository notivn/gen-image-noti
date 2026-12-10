// Loading state of /settings/ai-accounts: header (check + "Thêm kết nối" buttons), the failover note, then one panel
// per provider (ChatGPT | Gemini side by side on xl) with account-card placeholders in the same grid as the real page.
import { PanelSkeleton } from "@/components/app/panel"
import { Skeleton } from "@/components/ui/skeleton"
import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"

function CardSkeleton() {
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 lg:p-4">
      <div className="flex items-start gap-3">
        <Skeleton className="size-12 rounded-lg" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="h-5 w-20 rounded-full" />
        </div>
      </div>
      <div className="space-y-2">
        <Skeleton className="h-3.5 w-40" />
        <Skeleton className="h-3.5 w-32" />
        <Skeleton className="h-3.5 w-24" />
      </div>
      <div className="flex items-center justify-between border-t pt-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-5 w-9 rounded-full" />
      </div>
    </div>
  )
}

export default function AiAccountsLoading() {
  return (
    <div
      className="flex w-full flex-col"
      aria-busy="true"
      aria-label={t.loadingLabel}
    >
      <div className="flex flex-col gap-4 pb-4 sm:flex-row sm:items-start sm:justify-between md:pb-5">
        <div className="space-y-2">
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-10 w-40 rounded-4xl md:h-9" />
          <Skeleton className="h-10 w-36 rounded-4xl md:h-9" />
        </div>
      </div>
      <Skeleton className="mb-4 h-4 w-[28rem] max-w-full lg:mb-5" />
      <div className="flex flex-col gap-4 lg:gap-5 xl:grid xl:grid-cols-2 xl:items-start">
        <PanelSkeleton>
          <Skeleton className="h-14 w-full rounded-xl" />
          <div className="grid grid-cols-1 gap-3 min-[1800px]:grid-cols-2 md:grid-cols-2 xl:grid-cols-1">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        </PanelSkeleton>
        <PanelSkeleton>
          <CardSkeleton />
        </PanelSkeleton>
      </div>
    </div>
  )
}
