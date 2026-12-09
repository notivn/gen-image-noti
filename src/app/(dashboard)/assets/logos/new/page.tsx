// /assets/logos/new - admin uploads a logo and saves a placement preset (staff get 404).
import type { Metadata } from "next"

import { BreadcrumbLabel, PageHeader } from "@/components/app"
import { LogoPresetEditor } from "@/components/assets/logo-preset-editor"
import { assets as t } from "@/lib/i18n/vi/assets"
import { requireAdmin } from "@/server/auth/session"

import { logoPresetActions, logoSamples } from "../logo-actions"

export const metadata: Metadata = { title: t.logos.newMetaTitle }

export default async function NewLogoPresetPage() {
  await requireAdmin()
  return (
    <div className="flex w-full flex-col">
      <BreadcrumbLabel label={t.tabs.logos} href="/assets/logos" />
      <PageHeader
        title={t.logos.newTitle}
        description={t.logos.newDescription}
        backHref="/assets?tab=logos"
      />
      <LogoPresetEditor
        preset={null}
        samples={logoSamples()}
        actions={logoPresetActions}
      />
    </div>
  )
}
