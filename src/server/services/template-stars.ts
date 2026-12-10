// Starred prompt templates (per user): the /studio picker shows them first. A personal display preference, so no
// activity_log row (nothing shared changes). Unknown / deleted templates are ignored.
import { and, eq } from "drizzle-orm"

import { db, type Tx } from "@/server/db"
import { promptTemplates, promptTemplateStars } from "@/server/db/schema"

/** Ids of the templates `userId` starred. */
export async function listStarredTemplateIds(
  userId: string
): Promise<Set<string>> {
  const rows = await db
    .select({ id: promptTemplateStars.templateId })
    .from(promptTemplateStars)
    .where(eq(promptTemplateStars.userId, userId))
  return new Set(rows.map((r) => r.id))
}

/** Star or unstar; returns false when the template does not exist. Idempotent. */
export async function setTemplateStar(
  tx: Tx,
  userId: string,
  templateId: string,
  starred: boolean
): Promise<boolean> {
  if (!starred) {
    await tx
      .delete(promptTemplateStars)
      .where(
        and(
          eq(promptTemplateStars.userId, userId),
          eq(promptTemplateStars.templateId, templateId)
        )
      )
    return true
  }
  const [tpl] = await tx
    .select({ id: promptTemplates.id })
    .from(promptTemplates)
    .where(eq(promptTemplates.id, templateId))
  if (!tpl) return false
  await tx
    .insert(promptTemplateStars)
    .values({ userId, templateId })
    .onConflictDoNothing()
  return true
}
