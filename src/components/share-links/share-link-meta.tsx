"use client"
// Small shared pieces of the share-link lists: status pill, mode icon + label, expiry sentence, URL actions.
import {
  Globe02Icon,
  LockPasswordIcon,
  UserLock01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

import { ToneBadge, type StatusTone } from "@/components/app"
import { formatDateTime } from "@/lib/format"
import { shareLinks as t } from "@/lib/i18n/vi/share-links"
import type { ShareLinkMode, ShareLinkStatus } from "@/lib/schemas/share-links"

import type { ShareLinkView } from "./types"

const STATUS_TONE: Record<ShareLinkStatus, StatusTone> = {
  active: "success",
  expired: "warning",
  revoked: "neutral",
  unavailable: "danger",
}

export function ShareStatusBadge({ status }: { status: ShareLinkStatus }) {
  return <ToneBadge tone={STATUS_TONE[status]}>{t.status[status]}</ToneBadge>
}

export const MODE_ICONS: Record<ShareLinkMode, IconSvgElement> = {
  account: UserLock01Icon,
  public: Globe02Icon,
  password: LockPasswordIcon,
}

export function ShareModeLabel({ mode }: { mode: ShareLinkMode }) {
  return (
    <span className="inline-flex items-center gap-1">
      <HugeiconsIcon
        icon={MODE_ICONS[mode]}
        strokeWidth={2}
        className="size-3.5 shrink-0"
        aria-hidden
      />
      {t.modes[mode]}
    </span>
  )
}

/** "Không hết hạn" / "Hết hạn dd/MM/yyyy HH:mm" / "Đã hết hạn ..." / "Thu hồi ..." */
export function expiryText(link: ShareLinkView, timeZone: string): string {
  if (link.revokedAt)
    return t.list.revokedAt(formatDateTime(link.revokedAt, timeZone))
  if (!link.expiresAt) return t.list.never
  const when = formatDateTime(link.expiresAt, timeZone)
  return link.status === "expired"
    ? t.list.expiredAt(when)
    : t.list.expiresAt(when)
}

/** true when this browser can hand a URL to the system share sheet (phones). */
export function canShareUrl(): boolean {
  return (
    typeof navigator !== "undefined" && typeof navigator.share === "function"
  )
}

/** Open the system share sheet with the link; false when unsupported / cancelled. */
export async function shareUrlNative(url: string): Promise<boolean> {
  if (!canShareUrl()) return false
  try {
    await navigator.share({ url })
    return true
  } catch {
    return false
  }
}
