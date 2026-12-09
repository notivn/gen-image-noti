import type * as React from "react"
import { cn } from "cn"

import { Badge } from "@/components/ui/badge"

import { STATUS_TONE_CLASSES } from "./status-badge"
import type { StatusTone } from "./status"

/**
 * Ads Agent only (not vendored): a status pill coloured by a tone instead of a status kind - the same look as
 * StatusBadge (tone tokens + leading dot), for the statuses that have no `StatusKind` (Hermes, events, monitor, learned
 * outcomes). Never colour alone: the text says it.
 */
export function ToneBadge({
  tone,
  children,
  className,
}: {
  tone: StatusTone
  children: React.ReactNode
  className?: string
}) {
  const c = STATUS_TONE_CLASSES[tone]
  return (
    <Badge
      data-tone={tone}
      className={cn("rounded-full font-medium ring-1 ring-inset", c.badge, className)}
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", c.dot)} />
      {children}
    </Badge>
  )
}
