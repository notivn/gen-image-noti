// Tạo ảnh (/studio): mode switch + the generation form (product.md §4.1-4.3, ugc-compose.md).
// Pre-fill from the query string (team brief): ?mode=feedback|compose&template=<id>&count=<n>&character=<id>
// &background=<id>.
// Without ?mode the template's own mode wins, and ?character alone opens "Ghép UGC".
// ?from=<batchId> ("Tạo lại với cài đặt này", optional &count=<n>) copies every setting and input of a batch the
// user may see (library visibility rules); inputs that cannot be reused are left empty with a short note.
import type { Metadata } from "next"

import { PageHeader } from "@/components/app"
import { FakeModeNotice } from "@/components/app/fake-mode-notice"
import { StudioForm } from "@/components/studio/studio-form"
import { studio as t } from "@/lib/i18n/vi/studio"
import { parseStudioPrefill } from "@/lib/schemas/generation"
import { setTemplateStarAction } from "@/server/actions/assets"
import { createBatchAction } from "@/server/actions/generation"
import { requireUser } from "@/server/auth/session"
import { isGatewayFake } from "@/server/env"
import {
  getStudioData,
  getStudioPrefill,
} from "@/server/generation/studio-data"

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
  const batch = prefill.fromBatchId
    ? await getStudioPrefill(user, prefill.fromBatchId, data)
    : null

  let mode: StudioMode = prefill.mode
  if (!q.mode) {
    const tpl = prefill.templateId
      ? data.templates.find((x) => x.id === prefill.templateId)
      : undefined
    if (batch) mode = batch.mode
    else if (tpl) mode = tpl.mode
    else if (prefill.characterId) mode = "compose"
  }

  return (
    // xl: the page fills the screen height so the editor columns can stretch to the bottom
    <div className="flex w-full flex-col gap-4 md:gap-5 xl:flex-1">
      <PageHeader
        className="pb-0"
        title={t.title}
        description={t.description}
        actionsExtra={<ModeSwitch value={mode} />}
      />
      {isGatewayFake() && <FakeModeNotice />}
      <StudioForm
        // a new ?from= (or leaving it) starts a fresh form; switching modes keeps the same one
        key={prefill.fromBatchId ?? "new"}
        mode={mode}
        data={data}
        isAdmin={user.role === "admin"}
        prefill={{
          templateId: prefill.templateId,
          count: prefill.count,
          characterId: prefill.characterId,
          backgroundId: prefill.backgroundId,
          fromBatchId: prefill.fromBatchId,
          batch,
        }}
        action={createBatchAction}
        starAction={setTemplateStarAction}
      />
    </div>
  )
}
