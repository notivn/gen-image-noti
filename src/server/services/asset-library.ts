// Kho read models (Nhân vật, Logo, Prompt mẫu) - compact cards for pickers (studio, library) and the counts of the
// Tổng quan checklist. Framework-free, read-only: the Kho is shared by the team. Full list items, create / edit / hide
// live in services/prompt-templates.ts, characters.ts, logo-presets.ts.
import { and, asc, desc, eq, sql } from "drizzle-orm"

import { db, type DbOrTx } from "@/server/db"
import {
  aiAccounts,
  characters,
  logoPresets,
  promptTemplates,
} from "@/server/db/schema"
import type { GenerationMode } from "@/server/db/enums"

export interface CharacterCard {
  id: string
  name: string
  tags: string[]
  assetId: string
}

export interface LogoPresetCard {
  id: string
  name: string
  assetId: string
  isDefault: boolean
}

export interface PromptTemplateCard {
  id: string
  name: string
  description: string
  mode: GenerationMode
  active: boolean
}

export async function listCharacters(
  opts: { includeHidden?: boolean } = {},
  tx: DbOrTx = db
): Promise<CharacterCard[]> {
  return tx
    .select({
      id: characters.id,
      name: characters.name,
      tags: characters.tags,
      assetId: characters.assetId,
    })
    .from(characters)
    .where(opts.includeHidden ? undefined : eq(characters.hidden, false))
    .orderBy(desc(characters.createdAt))
}

export async function listLogoPresets(
  tx: DbOrTx = db
): Promise<LogoPresetCard[]> {
  return tx
    .select({
      id: logoPresets.id,
      name: logoPresets.name,
      assetId: logoPresets.assetId,
      isDefault: logoPresets.isDefault,
    })
    .from(logoPresets)
    .orderBy(desc(logoPresets.isDefault), asc(logoPresets.name))
}

/** Admins see inactive templates too; staff only the active ones. */
export async function listPromptTemplates(
  opts: { includeInactive?: boolean } = {},
  tx: DbOrTx = db
): Promise<PromptTemplateCard[]> {
  const rows = await tx
    .select({
      id: promptTemplates.id,
      name: promptTemplates.name,
      description: promptTemplates.description,
      mode: promptTemplates.mode,
      active: promptTemplates.active,
    })
    .from(promptTemplates)
    .where(
      opts.includeInactive ? undefined : and(eq(promptTemplates.active, true))
    )
    .orderBy(asc(promptTemplates.mode), asc(promptTemplates.sort))
  return rows.map((r) => ({ ...r, mode: r.mode as GenerationMode }))
}

export interface KhoCounts {
  /** active prompt templates */
  templates: number
  logos: number
  /** visible characters */
  characters: number
  /** enabled AI accounts (any status) */
  aiAccounts: number
}

/** Counts for the Tổng quan getting-started checklist (one round trip). */
export async function khoCounts(tx: DbOrTx = db): Promise<KhoCounts> {
  const res = await tx.execute<{
    templates: number
    logos: number
    characters: number
    ai_accounts: number
  }>(sql`select
    (select count(*)::int from ${promptTemplates} where ${promptTemplates.active}) as templates,
    (select count(*)::int from ${logoPresets}) as logos,
    (select count(*)::int from ${characters} where not ${characters.hidden}) as characters,
    (select count(*)::int from ${aiAccounts} where ${aiAccounts.enabled}) as ai_accounts`)
  const row = res.rows[0]
  return {
    templates: Number(row?.templates ?? 0),
    logos: Number(row?.logos ?? 0),
    characters: Number(row?.characters ?? 0),
    aiAccounts: Number(row?.ai_accounts ?? 0),
  }
}
