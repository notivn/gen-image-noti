// Loading state of the auth screens (/login, /login/2fa, /setup, /security/*): the same card as AuthCard (logo,
// title, description) with skeleton fields and the full-width submit button.
import { GlassCard } from "@/components/app"
import { Skeleton } from "@/components/ui/skeleton"
import { common } from "@/lib/i18n/vi/common"

export function AuthCardSkeleton({
  fields = 2,
  wide,
}: {
  /** number of label + input rows */
  fields?: number
  wide?: boolean
}) {
  return (
    <GlassCard
      strong
      role="status"
      aria-busy="true"
      aria-label={common.loading}
      className={
        wide
          ? "w-full px-5 pt-14 pb-8 sm:max-w-[560px] sm:p-8"
          : "w-full px-5 pt-14 pb-8 sm:max-w-[420px] sm:p-8"
      }
    >
      <div className="mb-6 flex flex-col items-center gap-4 sm:mb-7">
        <Skeleton className="h-9 w-32" />
        <Skeleton className="h-7 w-44" />
        <Skeleton className="h-4 w-64 max-w-full" />
      </div>
      <div className="flex flex-col gap-4">
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-10 w-full" />
          </div>
        ))}
        <Skeleton className="mt-1 h-10 w-full rounded-4xl" />
      </div>
    </GlassCard>
  )
}
