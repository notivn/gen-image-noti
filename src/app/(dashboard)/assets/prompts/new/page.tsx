// /assets/prompts/new - admin creates a prompt template (staff get 404).
import type { Metadata } from "next"

import { BreadcrumbLabel, PageHeader } from "@/components/app"
import { PromptTemplateForm } from "@/components/assets/prompt-template-form"
import { assets as t } from "@/lib/i18n/vi/assets"
import { requireAdmin } from "@/server/auth/session"

import { promptTemplateActions } from "../template-actions"

export const metadata: Metadata = { title: t.prompts.newMetaTitle }

export default async function NewPromptTemplatePage() {
  await requireAdmin()
  return (
    <div className="flex w-full flex-col">
      <BreadcrumbLabel label={t.tabs.prompts} href="/assets/prompts" />
      <PageHeader
        title={t.prompts.newTitle}
        description={t.prompts.newDescription}
        backHref="/assets?tab=prompts"
      />
      <PromptTemplateForm
        template={null}
        revisions={[]}
        actions={promptTemplateActions}
      />
    </div>
  )
}
