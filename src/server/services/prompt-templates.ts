// Prompt templates (product.md §4.6): admin CRUD, revision history, restore, duplicate, delete-or-archive.
// Framework-free; every write takes the caller's transaction and writes its activity_log row in it.
//
// Revisions: every save that changes the content (body / variations) writes a prompt_template_revisions row holding
// the content AS SAVED (author + time), so the newest revision is the current version and older ones can be restored.
// A template that has no revision yet (created before history existed) gets a baseline row of its old content first.
// Restoring copies a revision back into the template and writes a new revision (it is a save like any other).
//
// Delete: templates referenced by generation_batches are archived (active = false) instead, so the Thư viện keeps
// showing their name. There is no archived column yet (see the agent report), so "archived" reads as "Đang tắt".
import { and, asc, count, desc, eq, max, sql } from "drizzle-orm"

import type { ActivityActor } from "@/server/audit/activity"
import { logActivity } from "@/server/audit/activity"
import { UserFacingError } from "@/server/auth/errors"
import { db, type DbOrTx } from "@/server/db"
import type {
  AspectRatio,
  GenerationMode,
  ProviderPref,
} from "@/server/db/enums"
import {
  generationBatches,
  promptTemplateRevisions,
  promptTemplates,
  user,
} from "@/server/db/schema"
import { assets as t } from "@/lib/i18n/vi/assets"
import type {
  PromptTemplateInput,
  UpdatePromptTemplateInput,
} from "@/lib/schemas/assets"

export interface PromptTemplateListItem {
  id: string
  name: string
  description: string
  mode: GenerationMode
  active: boolean
  variationCount: number
  tags: string[]
  defaultCount: number
  defaultAspect: AspectRatio
  updatedAt: string
  updatedByName: string | null
  usedInBatches: number
}

export interface PromptTemplateDetail {
  id: string
  name: string
  description: string
  mode: GenerationMode
  body: string
  variations: string[]
  tags: string[]
  defaultCount: number
  defaultAspect: AspectRatio
  providerPref: ProviderPref
  active: boolean
  updatedAt: string
  updatedByName: string | null
}

export interface PromptTemplateRevisionView {
  id: string
  body: string
  variations: string[]
  editedByName: string | null
  createdAt: string
}

const usedCount = sql<number>`(select count(*)::int from ${generationBatches} where ${generationBatches.templateId} = ${promptTemplates.id})`

/** Every template (admins) or only the active ones (staff), mode then sort order. */
export async function listPromptTemplateItems(
  opts: { includeInactive?: boolean } = {},
  tx: DbOrTx = db
): Promise<PromptTemplateListItem[]> {
  const rows = await tx
    .select({
      id: promptTemplates.id,
      name: promptTemplates.name,
      description: promptTemplates.description,
      mode: promptTemplates.mode,
      active: promptTemplates.active,
      variations: promptTemplates.variations,
      tags: promptTemplates.tags,
      defaultCount: promptTemplates.defaultCount,
      defaultAspect: promptTemplates.defaultAspect,
      updatedAt: promptTemplates.updatedAt,
      updatedByName: user.name,
      usedInBatches: usedCount,
    })
    .from(promptTemplates)
    .leftJoin(user, eq(user.id, promptTemplates.updatedBy))
    .where(opts.includeInactive ? undefined : eq(promptTemplates.active, true))
    .orderBy(
      asc(promptTemplates.mode),
      desc(promptTemplates.active),
      asc(promptTemplates.sort),
      asc(promptTemplates.createdAt)
    )
  return rows.map(({ variations, ...r }) => ({
    ...r,
    mode: r.mode as GenerationMode,
    defaultAspect: r.defaultAspect as AspectRatio,
    variationCount: variations.length,
    updatedAt: r.updatedAt.toISOString(),
    usedInBatches: Number(r.usedInBatches ?? 0),
  }))
}

export async function getPromptTemplate(
  id: string,
  tx: DbOrTx = db
): Promise<PromptTemplateDetail | null> {
  const [row] = await tx
    .select({
      id: promptTemplates.id,
      name: promptTemplates.name,
      description: promptTemplates.description,
      mode: promptTemplates.mode,
      body: promptTemplates.body,
      variations: promptTemplates.variations,
      tags: promptTemplates.tags,
      defaultCount: promptTemplates.defaultCount,
      defaultAspect: promptTemplates.defaultAspect,
      providerPref: promptTemplates.providerPref,
      active: promptTemplates.active,
      updatedAt: promptTemplates.updatedAt,
      updatedByName: user.name,
    })
    .from(promptTemplates)
    .leftJoin(user, eq(user.id, promptTemplates.updatedBy))
    .where(eq(promptTemplates.id, id))
    .limit(1)
  if (!row) return null
  return {
    ...row,
    mode: row.mode as GenerationMode,
    defaultAspect: row.defaultAspect as AspectRatio,
    providerPref: row.providerPref as ProviderPref,
    updatedAt: row.updatedAt.toISOString(),
  }
}

/** Newest first; the first entry is the current content. */
export async function listPromptTemplateRevisions(
  templateId: string,
  opts: { limit?: number } = {},
  tx: DbOrTx = db
): Promise<PromptTemplateRevisionView[]> {
  const rows = await tx
    .select({
      id: promptTemplateRevisions.id,
      body: promptTemplateRevisions.body,
      variations: promptTemplateRevisions.variations,
      editedByName: user.name,
      createdAt: promptTemplateRevisions.createdAt,
    })
    .from(promptTemplateRevisions)
    .leftJoin(user, eq(user.id, promptTemplateRevisions.editedBy))
    .where(eq(promptTemplateRevisions.templateId, templateId))
    .orderBy(
      desc(promptTemplateRevisions.createdAt),
      desc(promptTemplateRevisions.id)
    )
    .limit(opts.limit ?? 50)
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))
}

/** true when body or variations differ (the versioned content). */
export function contentChanged(
  a: { body: string; variations: readonly string[] },
  b: { body: string; variations: readonly string[] }
): boolean {
  if (a.body !== b.body) return true
  if (a.variations.length !== b.variations.length) return true
  return a.variations.some((v, i) => v !== b.variations[i])
}

type TemplateRow = typeof promptTemplates.$inferSelect

async function lockTemplate(tx: DbOrTx, id: string): Promise<TemplateRow> {
  const [row] = await tx
    .select()
    .from(promptTemplates)
    .where(eq(promptTemplates.id, id))
    .for("update")
    .limit(1)
  if (!row) throw new UserFacingError(t.prompts.notFound)
  return row
}

async function writeRevision(
  tx: DbOrTx,
  templateId: string,
  content: { body: string; variations: string[] },
  editedBy: string | null,
  at?: Date
) {
  await tx.insert(promptTemplateRevisions).values({
    templateId,
    body: content.body,
    variations: content.variations,
    editedBy,
    ...(at ? { createdAt: at } : {}),
  })
}

/** Baseline revision of the stored content when the template has no history yet. */
async function ensureBaselineRevision(tx: DbOrTx, row: TemplateRow) {
  const [has] = await tx
    .select({ n: count() })
    .from(promptTemplateRevisions)
    .where(eq(promptTemplateRevisions.templateId, row.id))
  if ((has?.n ?? 0) > 0) return
  await writeRevision(
    tx,
    row.id,
    { body: row.body, variations: row.variations },
    row.updatedBy,
    // strictly older than the revision about to be written
    new Date(Math.min(row.updatedAt.getTime(), Date.now() - 1000))
  )
}

async function nextSort(tx: DbOrTx, mode: GenerationMode): Promise<number> {
  const [row] = await tx
    .select({ m: max(promptTemplates.sort) })
    .from(promptTemplates)
    .where(eq(promptTemplates.mode, mode))
  return (row?.m ?? -1) + 1
}

export async function createPromptTemplate(
  tx: DbOrTx,
  input: PromptTemplateInput,
  actor: ActivityActor
): Promise<{ id: string }> {
  const [row] = await tx
    .insert(promptTemplates)
    .values({
      ...input,
      sort: await nextSort(tx, input.mode),
      updatedBy: actor.id,
    })
    .returning({ id: promptTemplates.id })
  const id = row!.id
  await writeRevision(tx, id, input, actor.id)
  await logActivity(tx, {
    actor,
    action: "prompt_template.create",
    target: { type: "prompt_template", id, label: input.name },
    metadata: { mode: input.mode, variations: input.variations.length },
  })
  return { id }
}

const FIELDS = [
  "name",
  "description",
  "mode",
  "body",
  "variations",
  "tags",
  "defaultCount",
  "defaultAspect",
  "providerPref",
  "active",
] as const

export async function updatePromptTemplate(
  tx: DbOrTx,
  input: UpdatePromptTemplateInput,
  actor: ActivityActor
): Promise<{ changed: boolean; contentChanged: boolean }> {
  const row = await lockTemplate(tx, input.id)
  const changedFields = FIELDS.filter((f) =>
    f === "variations" || f === "tags"
      ? contentChanged(
          { body: "", variations: row[f] },
          { body: "", variations: input[f] }
        )
      : row[f] !== input[f]
  )
  if (changedFields.length === 0)
    return { changed: false, contentChanged: false }
  const content = contentChanged(row, input)
  if (content) await ensureBaselineRevision(tx, row)
  const { id, ...values } = input
  await tx
    .update(promptTemplates)
    .set({
      ...values,
      // moving to another mode puts the template last in that mode
      ...(row.mode !== input.mode
        ? { sort: await nextSort(tx, input.mode) }
        : {}),
      updatedBy: actor.id,
      updatedAt: new Date(),
    })
    .where(eq(promptTemplates.id, id))
  if (content) await writeRevision(tx, id, input, actor.id)
  await logActivity(tx, {
    actor,
    action: "prompt_template.update",
    target: { type: "prompt_template", id, label: input.name },
    metadata: {
      fields: changedFields,
      before: Object.fromEntries(
        changedFields
          .filter((f) => f !== "body" && f !== "variations" && f !== "tags")
          .map((f) => [f, row[f]])
      ),
    },
  })
  return { changed: true, contentChanged: content }
}

export async function setPromptTemplateActive(
  tx: DbOrTx,
  id: string,
  active: boolean,
  actor: ActivityActor
): Promise<void> {
  const row = await lockTemplate(tx, id)
  if (row.active === active) return
  await tx
    .update(promptTemplates)
    .set({ active, updatedBy: actor.id, updatedAt: new Date() })
    .where(eq(promptTemplates.id, id))
  await logActivity(tx, {
    actor,
    action: "prompt_template.update",
    target: { type: "prompt_template", id, label: row.name },
    metadata: { fields: ["active"], before: { active: row.active } },
  })
}

export async function restorePromptTemplateRevision(
  tx: DbOrTx,
  templateId: string,
  revisionId: string,
  actor: ActivityActor
): Promise<{ changed: boolean }> {
  const row = await lockTemplate(tx, templateId)
  const [rev] = await tx
    .select()
    .from(promptTemplateRevisions)
    .where(
      and(
        eq(promptTemplateRevisions.id, revisionId),
        eq(promptTemplateRevisions.templateId, templateId)
      )
    )
    .limit(1)
  if (!rev) throw new UserFacingError(t.prompts.notFound)
  if (!contentChanged(row, rev)) return { changed: false }
  await ensureBaselineRevision(tx, row)
  await tx
    .update(promptTemplates)
    .set({
      body: rev.body,
      variations: rev.variations,
      updatedBy: actor.id,
      updatedAt: new Date(),
    })
    .where(eq(promptTemplates.id, templateId))
  await writeRevision(tx, templateId, rev, actor.id)
  await logActivity(tx, {
    actor,
    action: "prompt_template.restore",
    target: { type: "prompt_template", id: templateId, label: row.name },
    metadata: { revisionId, revisionCreatedAt: rev.createdAt.toISOString() },
  })
  return { changed: true }
}

export async function duplicatePromptTemplate(
  tx: DbOrTx,
  id: string,
  actor: ActivityActor
): Promise<{ id: string }> {
  const [row] = await tx
    .select()
    .from(promptTemplates)
    .where(eq(promptTemplates.id, id))
    .limit(1)
  if (!row) throw new UserFacingError(t.prompts.notFound)
  const name = `${row.name}${t.prompts.copySuffix}`.slice(0, 80)
  return createPromptTemplate(
    tx,
    {
      name,
      description: row.description,
      mode: row.mode as GenerationMode,
      body: row.body,
      variations: row.variations,
      tags: row.tags,
      defaultCount: row.defaultCount,
      defaultAspect: row.defaultAspect as AspectRatio,
      providerPref: row.providerPref as ProviderPref,
      // a copy starts switched off: staff never see a half-edited duplicate
      active: false,
    },
    actor
  )
}

/** Hard delete when unused; archive (active = false) when generation batches reference it. */
export async function deletePromptTemplate(
  tx: DbOrTx,
  id: string,
  actor: ActivityActor
): Promise<{ result: "deleted" | "archived"; usedIn: number }> {
  const row = await lockTemplate(tx, id)
  const [used] = await tx
    .select({ n: count() })
    .from(generationBatches)
    .where(eq(generationBatches.templateId, id))
  const usedIn = used?.n ?? 0
  if (usedIn > 0) {
    if (row.active)
      await tx
        .update(promptTemplates)
        .set({ active: false, updatedBy: actor.id, updatedAt: new Date() })
        .where(eq(promptTemplates.id, id))
    await logActivity(tx, {
      actor,
      action: "prompt_template.delete",
      target: { type: "prompt_template", id, label: row.name },
      metadata: { archived: true, usedIn },
    })
    return { result: "archived", usedIn }
  }
  await tx.delete(promptTemplates).where(eq(promptTemplates.id, id))
  await logActivity(tx, {
    actor,
    action: "prompt_template.delete",
    target: { type: "prompt_template", id, label: row.name },
    metadata: { archived: false, mode: row.mode },
  })
  return { result: "deleted", usedIn: 0 }
}
