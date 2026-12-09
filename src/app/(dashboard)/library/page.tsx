// Thư viện (/library): batch cards, newest first (product.md §4.4). Filters and paging come with the library feature.
import type { Metadata } from "next"
import Link from "next/link"
import { AiMagicIcon, Album01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { EmptyState, PageHeader } from "@/components/app"
import { BatchCard, BatchGrid } from "@/components/library/batch-card"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { library as t } from "@/lib/i18n/vi/library"
import { requireUser } from "@/server/auth/session"
import { listBatches } from "@/server/services/library"

export const metadata: Metadata = { title: t.metaTitle }

function NewBatchButton({ label }: { label: string }) {
  return (
    <Button variant="brand" className="h-10 md:h-9" asChild>
      <Link href="/studio">
        <HugeiconsIcon icon={AiMagicIcon} strokeWidth={2} data-icon="inline-start" aria-hidden />
        {label}
      </Link>
    </Button>
  )
}

export default async function LibraryPage() {
  const { user } = await requireUser()
  const batches = await listBatches(user, { limit: 60 })
  const empty = batches.length === 0
  // exactly one brand button: in the header when there are batches, in the empty state otherwise
  return (
    <div className="flex w-full flex-col">
      <PageHeader
        title={t.title}
        description={t.description}
        primaryAction={empty ? undefined : <NewBatchButton label={t.newBatch} />}
      />
      {empty ? (
        <Card className="py-0">
          <EmptyState
            icon={Album01Icon}
            title={t.empty.title}
            description={t.empty.description}
            action={<NewBatchButton label={t.empty.action} />}
          />
        </Card>
      ) : (
        <BatchGrid label={t.listLabel}>
          {batches.map((b) => (
            <li key={b.id}>
              <BatchCard batch={b} showOwner={user.role === "admin"} />
            </li>
          ))}
        </BatchGrid>
      )}
    </div>
  )
}
