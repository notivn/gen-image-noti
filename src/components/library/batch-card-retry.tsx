"use client"
// "Thử lại" on a failed batch card (Thư viện / Tổng quan): re-queues the failed images through the server action the
// page passes down (client code never imports src/server), then refreshes the page data.
import * as React from "react"
import { useRouter } from "next/navigation"
import { RefreshIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { ActionResult } from "@/lib/action-result"
import { common } from "@/lib/i18n/vi/common"
import { library as t } from "@/lib/i18n/vi/library"

export type RetryFailedAction = (
  input: unknown
) => Promise<ActionResult<{ retried: number }>>

export function BatchCardRetry({
  batchId,
  title,
  retryFailed,
}: {
  batchId: string
  title: string
  retryFailed: RetryFailedAction
}) {
  const router = useRouter()
  const [pending, startTransition] = React.useTransition()
  const retry = () =>
    startTransition(async () => {
      try {
        const res = await retryFailed({ batchId })
        if (!res.ok) {
          toast.error(res.error)
          return
        }
        toast.success(res.message ?? t.toast.retried(res.data.retried))
        router.refresh()
      } catch {
        toast.error(common.networkError)
      }
    })
  return (
    <Button
      size="sm"
      variant="outline"
      className="relative z-10 shrink-0 bg-card pointer-coarse:h-10"
      onClick={retry}
      disabled={pending}
      aria-label={t.card.retryLabel(title)}
    >
      {pending ? (
        <Spinner aria-hidden />
      ) : (
        <HugeiconsIcon
          icon={RefreshIcon}
          strokeWidth={2}
          data-icon="inline-start"
          aria-hidden
        />
      )}
      {t.card.retry}
    </Button>
  )
}
