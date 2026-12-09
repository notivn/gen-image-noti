// Tạo ảnh (/studio): mode switch + the generation form (product.md §4.1-4.3).
// Skeleton: the form itself is built by the studio feature; this page only fixes layout, copy and the mode URL.
import type { Metadata } from "next"
import { Image02Icon, PackageIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { EmptyState, PageHeader } from "@/components/app"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { studio as t } from "@/lib/i18n/vi/studio"
import { requireUser } from "@/server/auth/session"

import { ModeSwitch, type StudioMode } from "./mode-switch"

export const metadata: Metadata = { title: t.metaTitle }

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string | string[] }>
}) {
  await requireUser()
  const raw = (await searchParams).mode
  const mode: StudioMode = raw === "compose" ? "compose" : "feedback"
  const compose = mode === "compose"
  return (
    <div className="flex w-full flex-col gap-5">
      <PageHeader className="pb-0" title={t.title} description={t.description} />
      <ModeSwitch value={mode} />
      <Card className="py-0">
        <EmptyState
          icon={compose ? PackageIcon : Image02Icon}
          title={
            compose
              ? t.placeholder.composeTitle
              : t.placeholder.feedbackTitle
          }
          description={
            <>
              {compose
                ? t.placeholder.composeDescription
                : t.placeholder.feedbackDescription}{" "}
              {t.placeholder.soon}
            </>
          }
          action={
            <Button variant="brand" className="h-10" disabled>
              <HugeiconsIcon icon={Image02Icon} strokeWidth={2} data-icon="inline-start" aria-hidden />
              {t.placeholder.upload}
            </Button>
          }
        />
      </Card>
    </div>
  )
}
