// /assets/logos/[id] - admin edits a logo preset (staff get 404: they only pick presets).
import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { BreadcrumbLabel, PageHeader } from "@/components/app"
import { LogoPresetDeleteButton } from "@/components/assets/logo-preset-delete-button"
import { LogoPresetEditor } from "@/components/assets/logo-preset-editor"
import { assets as t } from "@/lib/i18n/vi/assets"
import { requireAdmin } from "@/server/auth/session"
import { getLogoPreset } from "@/server/services/logo-presets"

import { logoPresetActions, logoSamples } from "../logo-actions"

export const metadata: Metadata = { title: t.logos.editMetaTitle }

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function LogoPresetPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireAdmin()
  const { id } = await params
  if (!UUID_RE.test(id)) notFound()
  const preset = await getLogoPreset(id)
  if (!preset) notFound()
  return (
    <div className="flex w-full flex-col">
      <BreadcrumbLabel label={t.tabs.logos} href="/assets/logos" />
      <BreadcrumbLabel label={preset.name} />
      <PageHeader
        title={preset.name}
        description={t.logos.newDescription}
        backHref="/assets?tab=logos"
        actionsExtra={
          <LogoPresetDeleteButton
            preset={{ id: preset.id, name: preset.name }}
            remove={logoPresetActions.remove}
          />
        }
      />
      <LogoPresetEditor
        preset={preset}
        samples={logoSamples()}
        actions={logoPresetActions}
      />
    </div>
  )
}
