"use client"

// "Có bản cập nhật" banner at the top of every dashboard page (admins only: `latestVersion` is null for staff).
// Data comes from the layout's VersionBadge (one small DB row, never GitHub). "Để sau" hides it for THAT version
// (cookie, 180 days; the server reads it so the banner does not flash back). Not shown on /settings/updates itself.
// The page's one `brand` button belongs to the page, so "Cập nhật ngay" here uses the solid `default` variant.
import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { CircleArrowUp02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { UPDATES_HREF, useAppVersion } from "@/components/app/app-version"
import { Button } from "@/components/ui/button"
import { updates as t } from "@/lib/i18n/vi/updates"
import {
  UPDATE_BANNER_COOKIE,
  UPDATE_BANNER_COOKIE_MAX_AGE,
} from "@/lib/update-types"
import { displayVersion } from "@/lib/version"

export function UpdateBanner({ className }: { className?: string }) {
  const v = useAppVersion()
  const pathname = usePathname()
  const [dismissed, setDismissed] = React.useState<string | null>(null)
  const latest = v?.latestVersion ?? null
  if (!v || !latest || v.bannerDismissed || dismissed === latest) return null
  if (pathname === UPDATES_HREF || pathname?.startsWith(`${UPDATES_HREF}/`))
    return null

  const dismiss = () => {
    document.cookie = `${UPDATE_BANNER_COOKIE}=${encodeURIComponent(latest)}; path=/; max-age=${UPDATE_BANNER_COOKIE_MAX_AGE}; samesite=lax`
    setDismissed(latest)
  }
  const notes = v.notesPreview ?? []

  return (
    <section
      aria-labelledby="update-banner-title"
      data-slot="update-banner"
      className={cn(
        "mb-4 flex flex-col gap-3 rounded-2xl border border-brand-red/30 bg-brand-red/5 p-4 md:mb-6 md:flex-row md:items-center md:gap-4",
        className
      )}
    >
      <div className="flex min-w-0 flex-1 gap-3">
        <HugeiconsIcon
          icon={CircleArrowUp02Icon}
          strokeWidth={2}
          className="mt-0.5 size-5 shrink-0 text-brand-ink"
          aria-hidden
        />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="update-banner-title" className="text-sm font-semibold">
            {t.banner.title}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t.banner.body(displayVersion(latest), displayVersion(v.current))}
          </p>
          {notes.length > 0 && (
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[13px] text-muted-foreground">
              {notes.map((n, i) => (
                <li key={i} className="break-words">
                  <span className="line-clamp-2">{n}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="flex shrink-0 justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          className="h-10 md:h-9"
          onClick={dismiss}
        >
          {t.banner.later}
        </Button>
        <Button variant="default" className="h-10 md:h-9" asChild>
          <Link href={UPDATES_HREF}>{t.banner.open}</Link>
        </Button>
      </div>
    </section>
  )
}
