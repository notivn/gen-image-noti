// Hướng dẫn (/guide) + Tổng quan checklist: how far the team / the viewer got with the recommended setup (sample
// characters, backgrounds, starred templates, own batches, logos, AI accounts). One read-only query, framework-free.
import { sql } from "drizzle-orm"

import { db, type DbOrTx } from "@/server/db"
import {
  aiAccounts,
  backgrounds,
  characters,
  generationBatches,
  logoPresets,
  promptTemplateStars,
  promptTemplates,
} from "@/server/db/schema"

export interface GuideProgress {
  /** visible characters of the shared Kho */
  characters: number
  /** visible backgrounds of the shared Kho */
  backgrounds: number
  /** active prompt templates */
  templates: number
  /** templates the viewer starred (stars are personal) */
  starred: number
  /** batches the viewer created (not deleted) */
  batches: number
  logos: number
  /** enabled AI accounts */
  aiAccounts: number
}

export async function guideProgress(
  viewer: { id: string },
  tx: DbOrTx = db
): Promise<GuideProgress> {
  const res = await tx.execute<Record<keyof GuideProgress, number>>(sql`select
    (select count(*)::int from ${characters} where not ${characters.hidden}) as characters,
    (select count(*)::int from ${backgrounds} where not ${backgrounds.hidden}) as backgrounds,
    (select count(*)::int from ${promptTemplates} where ${promptTemplates.active}) as templates,
    (select count(*)::int from ${promptTemplateStars} s
       join ${promptTemplates} p on p.id = s.template_id
       where s.user_id = ${viewer.id} and p.active) as starred,
    (select count(*)::int from ${generationBatches}
       where ${generationBatches.ownerId} = ${viewer.id} and ${generationBatches.deletedAt} is null) as batches,
    (select count(*)::int from ${logoPresets}) as logos,
    (select count(*)::int from ${aiAccounts} where ${aiAccounts.enabled}) as "aiAccounts"`)
  const row = res.rows[0]
  const n = (k: keyof GuideProgress) => Number(row?.[k] ?? 0)
  return {
    characters: n("characters"),
    backgrounds: n("backgrounds"),
    templates: n("templates"),
    starred: n("starred"),
    batches: n("batches"),
    logos: n("logos"),
    aiAccounts: n("aiAccounts"),
  }
}
