// Tạo ảnh (/studio): mode switch + the generation form (product.md §4.1-4.3, ugc-compose.md).
// Pre-fill from the query string (team brief): ?mode=feedback|compose&template=<id>&count=<n>&character=<id>.
// Without ?mode the template's own mode wins, and ?character alone opens "Ghép UGC".
import type { Metadata } from "next"

import { PageHeader } from "@/components/app"
import { StudioForm } from "@/components/studio/studio-form"
import { studio as t } from "@/lib/i18n/vi/studio"
import { parseStudioPrefill } from "@/lib/schemas/generation"
import { createBatchAction } from "@/server/actions/generation"
import { requireUser } from "@/server/auth/session"
import { getStudioData } from "@/server/generation/studio-data"

import { ModeSwitch, type StudioMode } from "./mode-switch"

export const metadata: Metadata = { title: t.metaTitle }

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { user } = await requireUser()
  const q = await searchParams
  const prefill = parseStudioPrefill(q)
  const data = await getStudioData(user)

  let mode: StudioMode = prefill.mode
  if (!q.mode) {
    const tpl = prefill.templateId
      ? data.templates.find((x) => x.id === prefill.templateId)
      : undefined
    if (tpl) mode = tpl.mode
    else if (prefill.characterId) mode = "compose"
  }

  return (
    <div className="flex w-full flex-col gap-4 md:gap-5">
      <PageHeader
        className="pb-0"
        title={t.title}
        description={t.description}
      />
      <ModeSwitch value={mode} />
      <StudioForm
        mode={mode}
        data={data}
        isAdmin={user.role === "admin"}
        prefill={{
          templateId: prefill.templateId,
          count: prefill.count,
          characterId: prefill.characterId,
        }}
        action={createBatchAction}
      />
    </div>
  )
}
