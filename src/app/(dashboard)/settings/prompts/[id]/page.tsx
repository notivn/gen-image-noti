// /settings/prompts/[id] - Quản trị → Prompt mẫu → name: admins edit the template (+ history, restore, duplicate,
// delete, "Chạy thử 1 ảnh") and star it for themselves. Staff never get here (requireAdmin).
import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { BreadcrumbLabel, PageHeader, ToneBadge } from "@/components/app"
import { PROMPTS_HREF } from "@/components/assets/prompt-routes"
import { PromptTemplateForm } from "@/components/assets/prompt-template-form"
import {
  PromptTemplateHeaderActions,
  PromptTemplateStarToggle,
} from "@/components/assets/prompt-template-header-actions"
import { Badge } from "@/components/ui/badge"
import { assets as t } from "@/lib/i18n/vi/assets"
import { requireAdmin } from "@/server/auth/session"
import {
  getPromptTemplate,
  listPromptTemplateRevisions,
} from "@/server/services/prompt-templates"
import { listStarredTemplateIds } from "@/server/services/template-stars"

import { promptTemplateActions } from "../template-actions"

export const metadata: Metadata = { title: t.prompts.editMetaTitle }

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function PromptTemplatePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { user } = await requireAdmin()
  const { id } = await params
  if (!UUID_RE.test(id)) notFound()
  const template = await getPromptTemplate(id)
  if (!template) notFound()
  const [revisions, starredIds] = await Promise.all([
    listPromptTemplateRevisions(template.id),
    listStarredTemplateIds(user.id),
  ])

  return (
    <div className="flex w-full flex-col">
      <BreadcrumbLabel label={template.name} />
      <PageHeader
        title={template.name}
        titleMeta={
          <div className="flex flex-wrap items-center gap-2">
            <PromptTemplateStarToggle
              key={template.id}
              template={{ id: template.id, name: template.name }}
              starred={starredIds.has(template.id)}
              actions={promptTemplateActions}
            />
            <Badge variant="outline" className="rounded-full">
              {t.prompts.modes[template.mode]}
            </Badge>
            {!template.active && (
              <ToneBadge tone="neutral">{t.inactive}</ToneBadge>
            )}
          </div>
        }
        description={t.prompts.newDescription}
        backHref={PROMPTS_HREF}
        actionsExtra={
          <PromptTemplateHeaderActions
            template={{
              id: template.id,
              name: template.name,
              mode: template.mode,
            }}
            actions={promptTemplateActions}
          />
        }
      />
      <PromptTemplateForm
        template={template}
        revisions={revisions}
        actions={promptTemplateActions}
      />
    </div>
  )
}
