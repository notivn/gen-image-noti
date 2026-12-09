// /assets/prompts/[id] - admins edit the template (+ history, restore, duplicate, delete, "Chạy thử 1 ảnh");
// staff read it (prompt + variations) and jump to the studio with "Dùng mẫu này".
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { AiMagicIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { BreadcrumbLabel, PageHeader, ToneBadge } from "@/components/app"
import { PromptTemplateForm } from "@/components/assets/prompt-template-form"
import { PromptTemplateHeaderActions } from "@/components/assets/prompt-template-header-actions"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { assets as t } from "@/lib/i18n/vi/assets"
import { requireUser } from "@/server/auth/session"
import {
  getPromptTemplate,
  listPromptTemplateRevisions,
} from "@/server/services/prompt-templates"

import { promptTemplateActions } from "../template-actions"

export const metadata: Metadata = { title: t.prompts.editMetaTitle }

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function studioHref(id: string, mode: string) {
  return `/studio?${new URLSearchParams({ mode, template: id }).toString()}`
}

export default async function PromptTemplatePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { user } = await requireUser()
  const { id } = await params
  if (!UUID_RE.test(id)) notFound()
  const isAdmin = user.role === "admin"
  const template = await getPromptTemplate(id)
  // staff only see active templates
  if (!template || (!isAdmin && !template.active)) notFound()

  const crumbs = (
    <>
      <BreadcrumbLabel label={t.tabs.prompts} href="/assets/prompts" />
      <BreadcrumbLabel label={template.name} />
    </>
  )
  const badges = (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="outline" className="rounded-full">
        {t.prompts.modes[template.mode]}
      </Badge>
      {!template.active && <ToneBadge tone="neutral">{t.inactive}</ToneBadge>}
    </div>
  )

  if (!isAdmin) {
    return (
      <div className="flex w-full max-w-4xl flex-col">
        {crumbs}
        <PageHeader
          title={template.name}
          titleMeta={badges}
          description={template.description || t.prompts.viewDescription}
          backHref="/assets?tab=prompts"
          primaryAction={
            <Button variant="brand" className="h-10 md:h-9" asChild>
              <Link href={studioHref(template.id, template.mode)}>
                <HugeiconsIcon
                  icon={AiMagicIcon}
                  strokeWidth={2}
                  data-icon="inline-start"
                  aria-hidden
                />
                {t.prompts.useTemplate}
              </Link>
            </Button>
          }
        />
        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader>
              <CardTitle>{t.prompts.sections.prompt}</CardTitle>
              <CardDescription>
                {t.prompts.defaultCount(template.defaultCount)} ·{" "}
                {template.defaultAspect} ·{" "}
                {t.prompts.providers[template.providerPref]}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-6 break-words whitespace-pre-wrap">
                {template.body}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t.prompts.sections.variations}</CardTitle>
              <CardDescription>
                {t.prompts.sections.variationsHint}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {template.variations.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t.prompts.fields.noVariations}
                </p>
              ) : (
                <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm leading-6">
                  {template.variations.map((v, i) => (
                    <li key={i} className="break-words">
                      {v}
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  const revisions = await listPromptTemplateRevisions(template.id)
  return (
    <div className="flex w-full flex-col">
      {crumbs}
      <PageHeader
        title={template.name}
        titleMeta={badges}
        description={t.prompts.newDescription}
        backHref="/assets?tab=prompts"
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
