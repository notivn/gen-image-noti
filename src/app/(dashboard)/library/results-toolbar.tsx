// Header strip of the results column of /library: "Lô ảnh" + how many are shown, then the controls (Lưới / Danh sách,
// "Chọn lô"). md+: a strip with a bottom line inside the flat workspace, the same height as the "Bộ lọc" header of the
// xl filter column so both lines meet. Server-safe.
import { cn } from "cn"

export const RESULTS_HEADING_ID = "library-batches-title"

export function ResultsToolbar({
  title,
  hint,
  children,
  className,
}: {
  title: string
  hint?: React.ReactNode
  /** controls on the right */
  children?: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-2 pb-3 md:min-h-16 md:border-b md:px-4 md:py-2 lg:px-5",
        className
      )}
    >
      <div className="flex min-w-0 flex-1 basis-40 flex-col">
        <h2
          id={RESULTS_HEADING_ID}
          className="text-base leading-6 font-semibold"
        >
          {title}
        </h2>
        {hint && (
          <p
            className="text-[13px] leading-5 text-pretty text-muted-foreground"
            aria-live="polite"
          >
            {hint}
          </p>
        )}
      </div>
      {children && (
        <div className="flex shrink-0 items-center gap-1.5">{children}</div>
      )}
    </div>
  )
}
