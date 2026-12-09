// One block of the Studio form: numbered title, one-line hint, content. Mobile: full-width card; desktop: same card.
import * as React from "react"
import { cn } from "cn"

import { Card } from "@/components/ui/card"

export function FormSection({
  id,
  step,
  title,
  hint,
  aside,
  children,
  className,
}: {
  id?: string
  /** small number badge (compose steps 1/2/3) */
  step?: number
  title: string
  hint?: React.ReactNode
  /** right side of the header (e.g. "Đã tô đồ vật") */
  aside?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  const headingId = id ? `${id}-title` : undefined
  return (
    <Card
      id={id}
      aria-labelledby={headingId}
      role="group"
      className={cn("scroll-mt-24 gap-4 p-4 lg:p-5", className)}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          {step !== undefined && (
            <span
              aria-hidden
              className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-red/10 text-xs font-semibold text-brand-ink tabular-nums"
            >
              {step}
            </span>
          )}
          <div className="min-w-0">
            <h2 id={headingId} className="text-base leading-6 font-semibold">
              {title}
            </h2>
            {hint && (
              <p className="mt-0.5 text-[13px] text-pretty text-muted-foreground">
                {hint}
              </p>
            )}
          </div>
        </div>
        {aside}
      </div>
      {children}
    </Card>
  )
}
