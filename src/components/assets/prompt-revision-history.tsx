"use client"

// "Lịch sử sửa" of a prompt template: newest first (the first entry is the current content), each entry expandable
// to read the old prompt + variations, and "Khôi phục" (admins) which copies it back as a new save.
import * as React from "react"
import { useRouter } from "next/navigation"
import { ArrowDown01Icon, Undo02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"
import { toast } from "sonner"

import { ConfirmDialog, RelativeTime, ToneBadge } from "@/components/app"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { assets as tAssets } from "@/lib/i18n/vi/assets"
import { common } from "@/lib/i18n/vi/common"

import type { PromptTemplateActions, PromptTemplateRevisionView } from "./types"

const t = tAssets.prompts.history

export function PromptRevisionHistory({
  templateId,
  revisions,
  restore,
  dirty,
}: {
  templateId: string
  revisions: PromptTemplateRevisionView[]
  /** admins only */
  restore?: PromptTemplateActions["restore"]
  /** unsaved edits in the form: restoring would silently drop them */
  dirty?: boolean
}) {
  const router = useRouter()
  const [target, setTarget] = React.useState<PromptTemplateRevisionView | null>(
    null
  )

  if (revisions.length === 0)
    return <p className="text-sm text-muted-foreground">{t.empty}</p>

  async function confirmRestore() {
    if (!restore || !target) return false
    const res = await restore({ templateId, revisionId: target.id }).catch(
      () => null
    )
    if (!res) {
      toast.error(common.networkError)
      return false
    }
    if (!res.ok) {
      toast.error(res.error)
      return false
    }
    toast.success(res.message ?? t.restored)
    router.refresh()
  }

  return (
    <>
      <ol className="flex flex-col gap-2">
        {revisions.map((r, i) => (
          <li key={r.id}>
            <Collapsible className="rounded-xl border">
              <div className="flex items-center gap-2 py-1.5 pr-1.5 pl-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <RelativeTime value={r.createdAt} className="font-medium" />
                    {i === 0 && (
                      <ToneBadge tone="success">{t.current}</ToneBadge>
                    )}
                  </div>
                  <p className="truncate text-[13px] text-muted-foreground">
                    {t.by(r.editedByName ?? tAssets.unknownUser)} ·{" "}
                    {t.variations(r.variations.length)}
                  </p>
                </div>
                {restore && i > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="pointer-coarse:h-10"
                    onClick={() => {
                      if (dirty) return toast.warning(t.unsavedFirst)
                      setTarget(r)
                    }}
                  >
                    <HugeiconsIcon
                      icon={Undo02Icon}
                      strokeWidth={2}
                      data-icon="inline-start"
                      aria-hidden
                    />
                    {t.restore}
                  </Button>
                )}
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="group size-10 md:size-9"
                    aria-label={t.show}
                  >
                    <HugeiconsIcon
                      icon={ArrowDown01Icon}
                      strokeWidth={2}
                      className="transition-transform group-data-[state=open]:rotate-180"
                      aria-hidden
                    />
                  </Button>
                </CollapsibleTrigger>
              </div>
              <CollapsibleContent className="border-t px-3 py-3">
                <p className="text-[13px] leading-5 break-words whitespace-pre-wrap">
                  {r.body}
                </p>
                {r.variations.length > 0 && (
                  <ol className="mt-3 flex list-decimal flex-col gap-1 pl-5 text-[13px] leading-5 text-muted-foreground">
                    {r.variations.map((v, j) => (
                      <li key={j} className={cn("break-words")}>
                        {v}
                      </li>
                    ))}
                  </ol>
                )}
              </CollapsibleContent>
            </Collapsible>
          </li>
        ))}
      </ol>
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(o) => !o && setTarget(null)}
        title={t.restoreTitle}
        description={t.restoreDescription}
        confirmLabel={t.restore}
        onConfirm={confirmRestore}
      />
    </>
  )
}
