// Read model of the /studio page: prompt templates (with what the form needs: defaults, variation count, prompt
// body for "Xem prompt"), characters and logo presets of the Kho, AI-account availability for the estimate / empty
// states, and the upload size limit. No secrets (accounts are only counted). Framework-free.
import { and, asc, desc, eq } from "drizzle-orm"

import { db } from "@/server/db"
import type {
  AiProvider,
  AspectRatio,
  GenerationMode,
  ProviderPref,
} from "@/server/db/enums"
import {
  aiAccounts,
  assets,
  characters,
  logoPresets,
  promptTemplates,
} from "@/server/db/schema"
import { getSetting } from "@/server/settings/app-settings"

import { listUsableAccounts } from "./scheduler"
import { ensurePromptTemplatesSeeded } from "@/server/seed/prompt-templates"

export interface StudioTemplate {
  id: string
  mode: GenerationMode
  name: string
  description: string
  body: string
  variationCount: number
  defaultCount: number
  defaultAspect: AspectRatio
  providerPref: ProviderPref
  previewAssetId: string | null
  active: boolean
}

export interface StudioCharacter {
  id: string
  name: string
  tags: string[]
  assetId: string
  width: number | null
  height: number | null
}

export interface StudioLogo {
  id: string
  name: string
  assetId: string
  isDefault: boolean
}

export interface StudioAccounts {
  /** enabled accounts per provider (any health) */
  configured: Record<AiProvider, number>
  /** accounts that can take work right now per provider */
  usable: Record<AiProvider, number>
}

export interface StudioData {
  templates: StudioTemplate[]
  characters: StudioCharacter[]
  logos: StudioLogo[]
  accounts: StudioAccounts
  maxUploadEdge: number
}

export async function getStudioData(viewer: {
  role: "admin" | "staff"
}): Promise<StudioData> {
  // first visit straight to /studio on a fresh install: make sure the starter templates exist (no-op afterwards)
  await ensurePromptTemplatesSeeded()
  const [templates, chars, logos, enabled, usable, settings] =
    await Promise.all([
      db
        .select({
          id: promptTemplates.id,
          mode: promptTemplates.mode,
          name: promptTemplates.name,
          description: promptTemplates.description,
          body: promptTemplates.body,
          variations: promptTemplates.variations,
          defaultCount: promptTemplates.defaultCount,
          defaultAspect: promptTemplates.defaultAspect,
          providerPref: promptTemplates.providerPref,
          previewAssetId: promptTemplates.previewAssetId,
          active: promptTemplates.active,
        })
        .from(promptTemplates)
        .where(
          viewer.role === "admin" ? undefined : eq(promptTemplates.active, true)
        )
        .orderBy(
          desc(promptTemplates.active),
          asc(promptTemplates.sort),
          asc(promptTemplates.name)
        ),
      db
        .select({
          id: characters.id,
          name: characters.name,
          tags: characters.tags,
          assetId: characters.assetId,
          width: assets.width,
          height: assets.height,
        })
        .from(characters)
        .innerJoin(assets, eq(assets.id, characters.assetId))
        .where(eq(characters.hidden, false))
        .orderBy(desc(characters.createdAt)),
      db
        .select({
          id: logoPresets.id,
          name: logoPresets.name,
          assetId: logoPresets.assetId,
          isDefault: logoPresets.isDefault,
        })
        .from(logoPresets)
        .orderBy(desc(logoPresets.isDefault), asc(logoPresets.name)),
      db
        .select({ provider: aiAccounts.provider })
        .from(aiAccounts)
        .where(and(eq(aiAccounts.enabled, true))),
      listUsableAccounts("auto"),
      getSetting("image_processing"),
    ])

  const count = (rows: { provider: string }[]) => ({
    chatgpt: rows.filter((r) => r.provider === "chatgpt").length,
    gemini: rows.filter((r) => r.provider === "gemini").length,
  })

  return {
    templates: templates.map(({ variations, ...r }) => ({
      ...r,
      mode: r.mode as GenerationMode,
      defaultAspect: r.defaultAspect as AspectRatio,
      providerPref: r.providerPref as ProviderPref,
      variationCount: variations.filter((v) => v.trim()).length,
    })),
    characters: chars,
    logos,
    accounts: { configured: count(enabled), usable: count(usable) },
    maxUploadEdge: settings.maxUploadEdge,
  }
}
