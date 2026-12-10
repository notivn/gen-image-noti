// Quản trị → Prompt mẫu (/settings/prompts, admins): every template (on/off, star, edit, try, duplicate, delete),
// starred ones first. Staff pick templates only in the Tạo ảnh picker. The page's ONE brand button is
// "Thêm prompt mẫu" (in the header, or the empty state's action when there is no template yet).
import type { Metadata } from "next"
import Link from "next/link"
import { NoteEditIcon, PlusSignIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { cn } from "cn"

import { EmptyState, PageHeader } from "@/components/app"
import { KHO_PAGE_CLASS, KhoLayout } from "@/components/assets/kho-layout"
import { NEW_PROMPT_HREF } from "@/components/assets/prompt-routes"
import { PromptTemplateList } from "@/components/assets/prompt-template-list"
import type { PromptTemplateRow } from "@/components/assets/types"
import { Button } from "@/components/ui/button"
import { assets as tAssets } from "@/lib/i18n/vi/assets"
import { requireAdmin } from "@/server/auth/session"
import { ensureAllPromptTemplatesSeeded } from "@/server/seed/prompt-library-seed"
import { listPromptTemplateItems } from "@/server/services/prompt-templates"
import { listStarredTemplateIds } from "@/server/services/template-stars"

import { promptTemplateActions } from "./template-actions"

const t = tAssets.prompts

export const metadata: Metadata = { title: t.page.metaTitle }

export default async function PromptTemplatesPage() {
  const { user } = await requireAdmin()
  // the built-in library (idempotent; the overview and Tạo ảnh run it too)
  await ensureAllPromptTemplatesSeeded()
  const [items, starredIds] = await Promise.all([
    listPromptTemplateItems({ includeInactive: true }),
    listStarredTemplateIds(user.id),
  ])
  const templates: PromptTemplateRow[] = items
    .map((x) => ({ ...x, starred: starredIds.has(x.id) }))
    .sort((a, b) => Number(b.starred) - Number(a.starred))

  const addButton = (
    <Button variant="brand" className="h-10 md:h-9" asChild>
      <Link href={NEW_PROMPT_HREF}>
        <HugeiconsIcon
          icon={PlusSignIcon}
          strokeWidth={2}
          data-icon="inline-start"
          aria-hidden
        />
        {t.add}
      </Link>
    </Button>
  )
  const isEmpty = templates.length === 0

  return (
    // same full-height workspace as Kho (md+: fills the screen; xl+: one viewport tall, the list scrolls inside)
    <div className={cn(KHO_PAGE_CLASS, "gap-4")}>
      <PageHeader
        className="pb-0"
        title={t.page.title}
        description={t.page.description}
        primaryAction={isEmpty ? undefined : addButton}
      />
      {isEmpty ? (
        <KhoLayout
          title={t.page.title}
          bodyClassName="justify-center max-md:rounded-2xl max-md:bg-card max-md:ring-1 max-md:ring-foreground/10"
        >
          <EmptyState
            icon={NoteEditIcon}
            title={t.emptyTitle}
            description={t.emptyDescription}
            action={addButton}
          />
        </KhoLayout>
      ) : (
        <PromptTemplateList
          templates={templates}
          actions={promptTemplateActions}
        />
      )}
    </div>
  )
}
