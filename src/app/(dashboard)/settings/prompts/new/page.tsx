// /settings/prompts/new - Quản trị → Prompt mẫu → new: admin creates a prompt template.
import type { Metadata } from "next"

import { PageHeader } from "@/components/app"
import { PROMPTS_HREF } from "@/components/assets/prompt-routes"
import { PromptTemplateForm } from "@/components/assets/prompt-template-form"
import { assets as t } from "@/lib/i18n/vi/assets"
import { requireAdmin } from "@/server/auth/session"

import { promptTemplateActions } from "../template-actions"

export const metadata: Metadata = { title: t.prompts.newMetaTitle }

export default async function NewPromptTemplatePage() {
  await requireAdmin()
  return (
    <div className="flex w-full flex-col">
      <PageHeader
        title={t.prompts.newTitle}
        description={t.prompts.newDescription}
        backHref={PROMPTS_HREF}
      />
      <PromptTemplateForm
        template={null}
        revisions={[]}
        actions={promptTemplateActions}
      />
    </div>
  )
}
