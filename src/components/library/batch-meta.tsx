// Small read-only pieces shared by the batch card (grid), the batch row (list) and the batch page: folder label,
// tag chips and the absolute creation date-time (dd/MM/yyyy HH:mm in APP_TIMEZONE). Server-safe (no hooks).
import { Folder01Icon, Tag01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { DISPLAY_TZ, formatDateTime } from "@/lib/format"
import { library as t } from "@/lib/i18n/vi/library"

export function BatchFolderLabel({
  name,
  className,
}: {
  name: string
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full min-w-0 items-center gap-1 text-[13px] leading-5 text-muted-foreground",
        className
      )}
    >
      <HugeiconsIcon
        icon={Folder01Icon}
        strokeWidth={2}
        className="size-3.5 shrink-0"
        aria-hidden
      />
      <span className="sr-only">{`${t.card.folderPrefix} `}</span>
      <span className="truncate">{name}</span>
    </span>
  )
}

/** Up to `max` tag chips, then "+N" (the full list is in the accessible name / title). */
export function BatchTagChips({
  tags,
  max = 3,
  className,
}: {
  tags: string[]
  max?: number
  className?: string
}) {
  if (tags.length === 0) return null
  const shown = tags.slice(0, max)
  const rest = tags.length - shown.length
  return (
    <ul
      aria-label={t.card.tags}
      title={tags.join(", ")}
      className={cn("flex min-w-0 flex-wrap items-center gap-1", className)}
    >
      {shown.map((tag) => (
        <li
          key={tag}
          className="inline-flex h-6 max-w-40 min-w-0 items-center gap-1 rounded-full bg-muted px-2 text-xs font-medium text-foreground/80"
        >
          <HugeiconsIcon
            icon={Tag01Icon}
            strokeWidth={2}
            className="size-3 shrink-0 text-muted-foreground"
            aria-hidden
          />
          <span className="truncate">{tag}</span>
        </li>
      ))}
      {rest > 0 && (
        <li className="inline-flex h-6 items-center rounded-full px-1.5 text-xs text-muted-foreground tabular-nums">
          <span aria-hidden>{t.card.moreTags(rest)}</span>
          <span className="sr-only">{t.card.moreTagsLabel(rest)}</span>
        </li>
      )}
    </ul>
  )
}

/** "09/12/2026 14:30" (APP_TIMEZONE) as a <time>. */
export function BatchCreatedAt({
  value,
  timeZone = DISPLAY_TZ,
  className,
}: {
  value: string
  timeZone?: string
  className?: string
}) {
  return (
    <time dateTime={value} className={cn("tabular-nums", className)}>
      {formatDateTime(value, timeZone)}
    </time>
  )
}
