// Link chia sẻ (/library/shares): every share link of library images the viewer manages (staff: their own, admins:
// all) with status filter, copy, open, edit, revoke and delete (.agents/references/share-links.md, product.md §4.4b).
// Same flat full-height workspace as /library. Exactly one brand button: "Chọn ảnh để chia sẻ" in the header, or in
// the empty state when there is no link at all.
import type { Metadata } from "next"
import Link from "next/link"
import {
  Album01Icon,
  FilterRemoveIcon,
  Link04Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { EmptyState, PageHeader } from "@/components/app"
import {
  ShareLinksFilter,
  ShareLinksList,
} from "@/components/share-links/share-links-view"
import { Button } from "@/components/ui/button"
import { shareLinks as t } from "@/lib/i18n/vi/share-links"
import { parseShareListFilter } from "@/lib/schemas/share-links"
import {
  deleteShareLinkAction,
  revokeShareLinkAction,
  updateShareLinkAction,
} from "@/server/actions/share-links"
import { requireUser } from "@/server/auth/session"
import { env } from "@/server/env"
import { listShareLinks } from "@/server/services/share-links"

export const metadata: Metadata = { title: t.metaTitle }

function PickImageButton() {
  return (
    <Button variant="brand" className="h-10 md:h-9" asChild>
      <Link href="/library">
        <HugeiconsIcon
          icon={Album01Icon}
          strokeWidth={2}
          data-icon="inline-start"
          aria-hidden
        />
        {t.pickImage}
      </Link>
    </Button>
  )
}

export default async function ShareLinksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { user } = await requireUser()
  const filter = parseShareListFilter((await searchParams).status)
  const isAdmin = user.role === "admin"
  const { items, truncated } = await listShareLinks(user, { filter })
  // "no link at all" only when unfiltered; a filter with no match keeps the header button
  const none = items.length === 0 && filter === "all"
  const timeZone = env().APP_TIMEZONE

  return (
    <div className="flex w-full flex-col md:flex-1">
      <PageHeader
        title={t.title}
        description={isAdmin ? t.descriptionAdmin : t.description}
        primaryAction={none ? undefined : <PickImageButton />}
      />
      <section
        aria-labelledby="share-links-title"
        className="flex min-w-0 flex-1 flex-col md:overflow-clip md:rounded-2xl md:bg-card md:ring-1 md:ring-foreground/10"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pb-3 md:min-h-16 md:border-b md:px-4 md:py-2 lg:px-5">
          <div className="flex min-w-0 flex-1 basis-40 flex-col">
            <h2
              id="share-links-title"
              className="text-base leading-6 font-semibold"
            >
              {t.list.panelTitle}
            </h2>
            <p
              className="text-[13px] leading-5 text-muted-foreground tabular-nums"
              aria-live="polite"
            >
              {truncated
                ? t.list.truncated(items.length)
                : t.list.count(items.length)}
            </p>
          </div>
          {!none && <ShareLinksFilter filter={filter} />}
        </div>
        {none ? (
          <div className="flex flex-1 flex-col justify-center max-md:rounded-2xl max-md:bg-card max-md:ring-1 max-md:ring-foreground/10">
            <EmptyState
              icon={Link04Icon}
              title={t.empty.title}
              description={t.empty.description}
              action={<PickImageButton />}
            />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-1 flex-col justify-center">
            <EmptyState
              icon={FilterRemoveIcon}
              title={t.empty.filteredTitle}
              description={t.empty.filteredDescription}
              action={
                <Button variant="outline" className="h-10 md:h-9" asChild>
                  <Link href="/library/shares">{t.empty.showAll}</Link>
                </Button>
              }
            />
          </div>
        ) : (
          <ShareLinksList
            links={items}
            showCreator={isAdmin}
            timeZone={timeZone}
            actions={{
              update: updateShareLinkAction,
              revoke: revokeShareLinkAction,
              remove: deleteShareLinkAction,
            }}
          />
        )}
      </section>
    </div>
  )
}
