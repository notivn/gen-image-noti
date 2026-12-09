// Lô ảnh (/library/[batchId]): batch facts + image grid, one tile per item with its status (product.md §4.4).
// Skeleton: lightbox, multi-select, download, logo and retry come with the library feature.
import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import { notFound } from "next/navigation"
import { AiMagicIcon, Image02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PageHeader, RelativeTime, StatusBadge } from "@/components/app"
import { mediaUrl } from "@/components/library/batch-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { library as t } from "@/lib/i18n/vi/library"
import { requireUser } from "@/server/auth/session"
import { getBatchDetail } from "@/server/services/library"

export const metadata: Metadata = { title: t.batch.metaTitle }

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[13px] leading-5 text-muted-foreground">{label}</dt>
      <dd className="text-sm leading-5 font-medium">{children}</dd>
    </div>
  )
}

export default async function BatchPage({
  params,
}: {
  params: Promise<{ batchId: string }>
}) {
  const { user } = await requireUser()
  const { batchId } = await params
  if (!UUID_RE.test(batchId)) notFound()
  const batch = await getBatchDetail(user, batchId)
  if (!batch) notFound()
  const title = batch.templateName ?? t.card.untitled
  return (
    <div className="flex w-full flex-col gap-5">
      <PageHeader
        className="pb-0"
        backHref="/library"
        backLabel={t.batch.back}
        title={title}
        titleMeta={<StatusBadge kind="batch" status={batch.status} />}
        primaryAction={
          <Button variant="brand" className="h-10 md:h-9" asChild>
            <Link href={`/studio${batch.mode === "compose" ? "?mode=compose" : ""}`}>
              <HugeiconsIcon icon={AiMagicIcon} strokeWidth={2} data-icon="inline-start" aria-hidden />
              {t.batch.createMore}
            </Link>
          </Button>
        }
      />
      <Card className="py-4">
        <CardContent className="px-4">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Fact label={t.batch.createdAt}>
              <RelativeTime value={batch.createdAt} />
            </Fact>
            <Fact label={t.batch.count}>
              <span className="tabular-nums">
                {t.card.progress(batch.doneCount, batch.count)}
              </span>
            </Fact>
            <Fact label={t.batch.aspect}>{batch.aspect}</Fact>
            <Fact label={t.batch.provider}>{t.providers[batch.providerPref]}</Fact>
          </dl>
        </CardContent>
      </Card>
      <ul
        aria-label={t.batch.itemsLabel}
        className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5"
      >
        {batch.items.map((item) => (
          <li
            key={item.id}
            className="relative aspect-square overflow-hidden rounded-2xl border bg-muted"
          >
            {item.status === "done" && item.thumbAssetId ? (
              <Image
                src={mediaUrl(item.thumbAssetId)}
                alt={t.batch.itemAlt(item.idx + 1)}
                fill
                unoptimized
                sizes="(min-width: 1024px) 25vw, 50vw"
                className="object-cover"
              />
            ) : (
              <div className="flex size-full flex-col items-center justify-center gap-2 p-3 text-center text-muted-foreground">
                <HugeiconsIcon icon={Image02Icon} strokeWidth={1.75} className="size-6" aria-hidden />
                {item.status === "failed" && item.errorMessage && (
                  <p className="line-clamp-3 text-[13px] leading-5 text-destructive">
                    {item.errorMessage}
                  </p>
                )}
              </div>
            )}
            <StatusBadge
              kind="item"
              status={item.status}
              className="absolute top-2 left-2 bg-background/85 backdrop-blur"
            />
          </li>
        ))}
      </ul>
    </div>
  )
}
