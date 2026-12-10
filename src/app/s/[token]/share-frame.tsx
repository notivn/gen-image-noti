// Frame of the public share pages (/s/<token>): one plain full-screen surface, no app chrome, no brand, nothing about
// the app or the person who shared the image. Safe-area aware (notch / home indicator).
import type * as React from "react"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import { cn } from "cn"

export function ShareFrame({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <main
      className={cn(
        "flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6",
        className
      )}
    >
      {children}
    </main>
  )
}

/** Centred message card (password prompt, dead link). */
export function ShareCard({
  icon,
  title,
  description,
  children,
}: {
  icon: IconSvgElement
  title: string
  description: string
  children?: React.ReactNode
}) {
  return (
    <section className="w-full max-w-sm rounded-3xl bg-card p-6 text-center ring-1 ring-foreground/10 sm:p-8">
      <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-brand-red/10 text-brand-ink">
        <HugeiconsIcon
          icon={icon}
          strokeWidth={2}
          className="size-6"
          aria-hidden
        />
      </div>
      <h1 className="text-xl leading-7 font-semibold tracking-tight text-balance">
        {title}
      </h1>
      <p className="mt-1.5 text-sm text-pretty text-muted-foreground">
        {description}
      </p>
      {children}
    </section>
  )
}
