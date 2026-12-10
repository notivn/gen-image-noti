// Installs the prompt library (seed/prompt-library.ts, ~50 templates by giới tính / ngành hàng / cách dùng) into an
// existing database, once per template: a template whose seed key is already in the activity log (created before,
// even if an admin deleted it since) is never added again. Also labels the 8 starter templates (seed/prompt-templates.ts)
// when they still have no labels. Serialised with an advisory lock; checked once per process (cheap afterwards).
// Framework-free (no next/*).
import { and, eq, inArray, max, sql } from "drizzle-orm"

import { logActivity, SYSTEM_ACTOR } from "@/server/audit/activity"
import { withTx, type DbOrTx } from "@/server/db"
import {
  activityLog,
  promptTemplateRevisions,
  promptTemplates,
} from "@/server/db/schema"

import { PROMPT_LIBRARY } from "./prompt-library"
import { ensurePromptTemplatesSeeded } from "./prompt-templates"

/** advisory lock key (pg_advisory_xact_lock), distinct from the starter seed's */
const LIBRARY_LOCK_KEY = 7373812

/** labels of the starter templates, by seed key */
export const STARTER_TAGS: Record<string, string[]> = {
  "feedback-cosmetics-hand": ["Nữ", "Chăm sóc da", "Cầm tay"],
  "feedback-household": ["Unisex", "Đồ gia dụng", "Dùng trong nhà"],
  "feedback-fashion": ["Unisex", "Thời trang", "Mặc"],
  "feedback-food": ["Unisex", "Thực phẩm", "Ăn"],
  "feedback-unbox": ["Unisex", "Mở hộp"],
  "feedback-mirror-selfie": ["Unisex", "Selfie gương"],
  "compose-ugc-in-hand": ["Unisex", "Cầm tay"],
  "compose-ugc-review": ["Unisex", "Review"],
}

let checked: Promise<number> | null = null

/** Adds the missing library templates (first call of the process only). Returns how many were inserted. */
export function ensurePromptLibrarySeeded(): Promise<number> {
  checked ??= withTx(seedPromptLibraryInTx).catch((e: unknown) => {
    checked = null // try again on the next visit
    throw e
  })
  return checked
}

/** seed key -> template id of every seeded template that was ever created */
async function seededKeys(tx: DbOrTx): Promise<Map<string, string | null>> {
  const rows = await tx
    .select({
      key: sql<string>`${activityLog.metadata}->>'seed'`,
      id: activityLog.targetId,
    })
    .from(activityLog)
    .where(
      and(
        eq(activityLog.action, "prompt_template.create"),
        sql`${activityLog.metadata} ? 'seed'`
      )
    )
  return new Map(rows.map((r) => [r.key, r.id]))
}

export async function seedPromptLibraryInTx(tx: DbOrTx): Promise<number> {
  await tx.execute(sql`select pg_advisory_xact_lock(${LIBRARY_LOCK_KEY})`)
  const seen = await seededKeys(tx)

  // label the starter templates that are still unlabelled
  for (const [key, tags] of Object.entries(STARTER_TAGS)) {
    const id = seen.get(key)
    if (!id) continue
    await tx
      .update(promptTemplates)
      .set({ tags })
      .where(
        and(
          eq(promptTemplates.id, id),
          sql`cardinality(${promptTemplates.tags}) = 0`
        )
      )
  }

  const missing = PROMPT_LIBRARY.filter((s) => !seen.has(s.key))
  if (!missing.length) return 0
  const sortRows = await tx
    .select({ mode: promptTemplates.mode, m: max(promptTemplates.sort) })
    .from(promptTemplates)
    .where(
      inArray(
        promptTemplates.mode,
        missing.map((s) => s.mode)
      )
    )
    .groupBy(promptTemplates.mode)
  const nextSort = new Map(sortRows.map((r) => [r.mode, (r.m ?? -1) + 1]))
  for (const s of missing) {
    const sort = nextSort.get(s.mode) ?? 0
    nextSort.set(s.mode, sort + 1)
    const [row] = await tx
      .insert(promptTemplates)
      .values({
        mode: s.mode,
        name: s.name,
        description: s.description,
        body: s.body,
        variations: [...s.variations],
        tags: [...s.tags],
        defaultCount: s.defaultCount,
        defaultAspect: s.defaultAspect,
        providerPref: "auto",
        active: true,
        sort,
      })
      .returning({ id: promptTemplates.id })
    await tx.insert(promptTemplateRevisions).values({
      templateId: row!.id,
      body: s.body,
      variations: [...s.variations],
    })
    await logActivity(tx, {
      actor: SYSTEM_ACTOR,
      action: "prompt_template.create",
      target: { type: "prompt_template", id: row!.id, label: s.name },
      metadata: { seed: s.key },
    })
  }
  return missing.length
}

/** test hook: forget the per-process check */
export function resetPromptLibrarySeedCache(): void {
  checked = null
}

/** Starter templates on a fresh install, then the library. What pages call (cheap after the first visit). */
export async function ensureAllPromptTemplatesSeeded(): Promise<void> {
  await ensurePromptTemplatesSeeded()
  await ensurePromptLibrarySeeded()
}
