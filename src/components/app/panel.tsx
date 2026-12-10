// Studio design language shared by every dashboard page (owner 2026-12-10: "đồng bộ UI với UI của phần tạo ảnh").
//
//   <Panel>        a card with a compact header strip (16px title + 13px hint, divider), a padded body and an optional
//                  footer strip - the look of the Tạo ảnh cards ("Ảnh gốc", "Thành phần", "Xuất ảnh").
//   <PanelRow>     one list row inside a panel (icon/thumbnail tile 48px, label, name, meta, trailing control): the
//                  look of the Tạo ảnh slots.
//   <Inspector>    the right column of an editor page: (phones) a card in the flow + a glass bar stuck to the bottom;
//                  (lg) a sticky panel whose body scrolls and whose footer is the same bar (brand action inside).
//
// GEN-IMAGE (new file, not vendored).
import * as React from "react"
import { cn } from "cn"

import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

export interface PanelProps
  extends Omit<React.ComponentProps<"div">, "title"> {
  title: React.ReactNode
  /** one short line under the title */
  hint?: React.ReactNode
  /** small icon tile before the title */
  icon?: React.ReactNode
  /** right side of the header strip (badge, small button, count) */
  aside?: React.ReactNode
  /** footer strip under the body (actions, summary) */
  footer?: React.ReactNode
  /** heading level of the title (default 2) */
  level?: 2 | 3
  bodyClassName?: string
  headerClassName?: string
  footerClassName?: string
}

/** Card with a header strip, like the Tạo ảnh panels. Edge-to-edge lists: `bodyClassName="gap-0 p-0 lg:p-0"`. */
export function Panel({
  id,
  title,
  hint,
  icon,
  aside,
  footer,
  level = 2,
  className,
  bodyClassName,
  headerClassName,
  footerClassName,
  children,
  ...props
}: PanelProps) {
  const autoId = React.useId()
  const titleId = `${id ?? autoId}-title`
  const Heading = level === 3 ? "h3" : "h2"
  return (
    <Card
      // the labelled group inside gives screen readers the panel name
      id={id}
      className={cn("min-w-0 scroll-mt-24 gap-0 p-0", className)}
    >
      <div
        role="group"
        aria-labelledby={titleId}
        className="flex min-h-0 flex-1 flex-col"
        {...props}
      >
        <PanelHeader
          titleId={titleId}
          title={title}
          hint={hint}
          icon={icon}
          aside={aside}
          as={Heading}
          className={headerClassName}
        />
        {children !== undefined && children !== null && children !== false && (
          <div
            data-slot="panel-body"
            className={cn("flex min-h-0 flex-1 flex-col gap-4 p-4 lg:p-5", bodyClassName)}
          >
            {children}
          </div>
        )}
        {footer && <PanelFooter className={footerClassName}>{footer}</PanelFooter>}
      </div>
    </Card>
  )
}

/** The header strip alone (for cards with a custom body, e.g. the Tạo ảnh photo canvas). */
export function PanelHeader({
  titleId,
  title,
  hint,
  icon,
  aside,
  as: Heading = "h2",
  className,
}: {
  titleId?: string
  title: React.ReactNode
  hint?: React.ReactNode
  icon?: React.ReactNode
  aside?: React.ReactNode
  as?: "h2" | "h3"
  className?: string
}) {
  return (
    <div
      data-slot="panel-header"
      className={cn(
        "flex shrink-0 items-start gap-3 border-b px-4 py-3 lg:px-5",
        className
      )}
    >
      {icon && (
        <span
          aria-hidden
          className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-4"
        >
          {icon}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Heading id={titleId} className="text-base leading-6 font-semibold">
            {title}
          </Heading>
        </div>
        {hint && (
          <p className="text-[13px] text-pretty text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
      {aside && (
        <div className="flex shrink-0 items-center gap-2 self-center">
          {aside}
        </div>
      )}
    </div>
  )
}

export function PanelFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="panel-footer"
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-2 border-t px-4 py-3 lg:px-5",
        className
      )}
      {...props}
    />
  )
}

/**
 * One row of a panel list (Tạo ảnh slot look): 48px icon/thumbnail tile, small label, semibold name, meta line, and a
 * trailing control. Not interactive by itself: put a link/button in `title` (with an `after:absolute after:inset-0`
 * overlay) or in `trailing`. `trailing` sits above that overlay, so a decorative chevron there needs `pointer-events-none`.
 */
export function PanelRow({
  media,
  label,
  title,
  meta,
  badges,
  trailing,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "title"> & {
  media?: React.ReactNode
  label?: React.ReactNode
  title: React.ReactNode
  meta?: React.ReactNode
  badges?: React.ReactNode
  trailing?: React.ReactNode
}) {
  return (
    <div
      data-slot="panel-row"
      className={cn(
        "relative flex min-h-16 items-center gap-3 rounded-xl border bg-card px-3 py-2.5 transition-colors has-[a:hover]:bg-muted/40 has-[[data-row-link]:focus-visible]:ring-[3px] has-[[data-row-link]:focus-visible]:ring-ring/50",
        className
      )}
      {...props}
    >
      {media && (
        <span
          aria-hidden
          className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted text-muted-foreground [&_svg]:size-5"
        >
          {media}
        </span>
      )}
      <div className="min-w-0 flex-1">
        {label && (
          <p className="text-xs leading-4 text-muted-foreground">{label}</p>
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <div className="min-w-0 truncate text-sm leading-5 font-semibold">
            {title}
          </div>
          {badges}
        </div>
        {meta && (
          <div className="truncate text-xs leading-5 text-muted-foreground">
            {meta}
          </div>
        )}
      </div>
      {trailing && (
        <div className="relative z-10 flex shrink-0 items-center gap-1.5">
          {trailing}
        </div>
      )}
    </div>
  )
}

/**
 * Right column of an editor page. Phones: `contents` - the card sits in the page flow and the bar sticks to the
 * bottom above the bottom nav. lg+: a sticky column (card body scrolls, the bar is its footer). Put the page's one
 * `brand` button in `bar`.
 */
export function Inspector({
  label,
  title,
  hint,
  aside,
  bar,
  children,
  className,
  cardClassName,
  bodyClassName,
}: {
  /** accessible name of the column */
  label: string
  title?: React.ReactNode
  hint?: React.ReactNode
  aside?: React.ReactNode
  bar?: React.ReactNode
  children?: React.ReactNode
  className?: string
  cardClassName?: string
  bodyClassName?: string
}) {
  const titleId = React.useId()
  return (
    <aside
      aria-label={label}
      className={cn(
        "max-lg:contents lg:sticky lg:top-[calc(var(--app-topbar-offset,0px)+1rem)] lg:flex lg:max-h-[calc(100dvh-var(--app-topbar-offset,0px)-2rem)] lg:min-w-0 lg:flex-col",
        className
      )}
    >
      {(title || children) && (
        <Card
          className={cn(
            "min-w-0 gap-0 p-0 lg:min-h-0 lg:overflow-y-auto",
            bar && "lg:rounded-b-none",
            cardClassName
          )}
        >
          {title && (
            <PanelHeader
              titleId={titleId}
              title={title}
              hint={hint}
              aside={aside}
            />
          )}
          {children && (
            <div
              data-slot="panel-body"
              className={cn("flex flex-col gap-4 p-4 lg:p-5", bodyClassName)}
            >
              {children}
            </div>
          )}
        </Card>
      )}
      {bar && <InspectorBar>{bar}</InspectorBar>}
    </aside>
  )
}

/** The Tạo ảnh action bar: glass and sticky on phones, the inspector footer on lg+. */
export function InspectorBar({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="inspector-bar"
      className={cn(
        "glass-strong sticky bottom-[calc(var(--app-bottom-offset,0px)+0.5rem)] z-30 flex items-center gap-3 rounded-2xl px-3 py-2.5 shadow-lg ring-1 ring-foreground/10 lg:static lg:shrink-0 lg:flex-wrap lg:rounded-t-none lg:border-t lg:bg-card lg:px-5 lg:py-4 lg:shadow-none lg:[backdrop-filter:none]",
        className
      )}
      {...props}
    />
  )
}

/** Loading placeholder of a Panel: header strip (title + hint) and `rows` field-sized bars, or custom children. */
export function PanelSkeleton({
  rows = 2,
  className,
  bodyClassName,
  children,
}: {
  rows?: number
  className?: string
  bodyClassName?: string
  children?: React.ReactNode
}) {
  return (
    <Card className={cn("min-w-0 gap-0 p-0", className)}>
      <div className="flex flex-col gap-1.5 border-b px-4 py-3 lg:px-5">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-3.5 w-64 max-w-full" />
      </div>
      <div className={cn("flex flex-col gap-3 p-4 lg:p-5", bodyClassName)}>
        {children ??
          Array.from({ length: rows }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full rounded-xl" />
          ))}
      </div>
    </Card>
  )
}
