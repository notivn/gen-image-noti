// Catalog of background labels (Kho -> Ảnh nền -> Quản lý nhãn), same rules as services/character-tags.ts (kept in
// step by hand). backgrounds.tags keeps the names (what the prompt and the filters read); this table is the list users
// tick from. Anyone signed in may add labels; renaming / deleting rewrites every background, so it is admin only.
// Labels are compared case-insensitively; the catalog spelling wins. Framework-free; writes take the caller's tx.
import { asc, eq, sql } from "drizzle-orm"

import type { ActivityActor } from "@/server/audit/activity"
import { logActivity } from "@/server/audit/activity"
import { UserFacingError } from "@/server/auth/errors"
import { db, type DbOrTx } from "@/server/db"
import { backgroundTags, backgrounds } from "@/server/db/schema"
import { assets as t } from "@/lib/i18n/vi/assets"

export interface BackgroundTagItem {
  id: string
  name: string
  /** visible backgrounds carrying it */
  count: number
}

export interface BackgroundTagActor {
  id: string
  role: "admin" | "staff"
  activity: ActivityActor
}

/** Catalog, alphabetical (Vietnamese collation is not guaranteed: lower-case byte order), with usage counts. */
export async function listBackgroundTags(
  tx: DbOrTx = db
): Promise<BackgroundTagItem[]> {
  const rows = await tx
    .select({
      id: backgroundTags.id,
      name: backgroundTags.name,
      count: sql<number>`(select count(*)::int from ${backgrounds} c
        where not c.hidden
          and exists (select 1 from unnest(c.tags) x where lower(x) = lower("background_tags"."name")))`,
    })
    .from(backgroundTags)
    .orderBy(asc(sql`lower(${backgroundTags.name})`))
  return rows.map((r) => ({ ...r, count: Number(r.count) || 0 }))
}

/**
 * Catalog spelling for each label (case-insensitive match), new ones inserted. Returns the labels to store, in the
 * input order. Used by createBackground / updateBackground so a typed label joins the list.
 */
export async function upsertBackgroundTags(
  tx: DbOrTx,
  names: readonly string[],
  actorId: string | null
): Promise<string[]> {
  const clean = names.map((n) => n.replace(/\s+/g, " ").trim()).filter(Boolean)
  if (!clean.length) return []
  await tx
    .insert(backgroundTags)
    .values(clean.map((name) => ({ name, createdBy: actorId })))
    .onConflictDoNothing()
  const rows = await tx
    .select({ name: backgroundTags.name })
    .from(backgroundTags)
    .where(
      sql`lower(${backgroundTags.name}) in (${sql.join(
        clean.map((n) => sql`lower(${n})`),
        sql`, `
      )})`
    )
  const byKey = new Map(rows.map((r) => [r.name.toLowerCase(), r.name]))
  const out: string[] = []
  for (const n of clean) {
    const name = byKey.get(n.toLowerCase()) ?? n
    if (!out.some((o) => o.toLowerCase() === name.toLowerCase())) out.push(name)
  }
  return out
}

export async function createBackgroundTags(
  tx: DbOrTx,
  names: readonly string[],
  actor: BackgroundTagActor
): Promise<{ created: number }> {
  const before = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(backgroundTags)
  const stored = await upsertBackgroundTags(tx, names, actor.id)
  const after = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(backgroundTags)
  const created = Number(after[0]?.n ?? 0) - Number(before[0]?.n ?? 0)
  if (created > 0)
    await logActivity(tx, {
      actor: actor.activity,
      action: "background_tag.create",
      target: { type: "background_tag", id: null, label: stored.join(", ") },
      metadata: { names: stored },
    })
  return { created }
}

async function lockTag(tx: DbOrTx, id: string, actor: BackgroundTagActor) {
  if (actor.role !== "admin")
    throw new UserFacingError(t.backgroundTags.adminOnly)
  const [row] = await tx
    .select()
    .from(backgroundTags)
    .where(eq(backgroundTags.id, id))
    .for("update")
    .limit(1)
  if (!row) throw new UserFacingError(t.backgroundTags.notFound)
  return row
}

export async function renameBackgroundTag(
  tx: DbOrTx,
  input: { id: string; name: string },
  actor: BackgroundTagActor
): Promise<{ changed: boolean }> {
  const row = await lockTag(tx, input.id, actor)
  const name = input.name.replace(/\s+/g, " ").trim()
  if (name === row.name) return { changed: false }
  const [clash] = await tx
    .select({ id: backgroundTags.id })
    .from(backgroundTags)
    .where(
      sql`lower(${backgroundTags.name}) = lower(${name}) and ${backgroundTags.id} <> ${row.id}`
    )
    .limit(1)
  if (clash) throw new UserFacingError(t.backgroundTags.exists(name))
  await tx
    .update(backgroundTags)
    .set({ name })
    .where(eq(backgroundTags.id, row.id))
  // every background carrying the old label (any case) gets the new spelling, order kept
  await tx.execute(sql`
    update backgrounds c set tags = array(
      select case when lower(x) = lower(${row.name}) then ${name} else x end
      from unnest(c.tags) with ordinality u(x, ord) order by ord),
      updated_at = now()
    where exists (select 1 from unnest(c.tags) y where lower(y) = lower(${row.name}))`)
  await logActivity(tx, {
    actor: actor.activity,
    action: "background_tag.rename",
    target: { type: "background_tag", id: row.id, label: name },
    metadata: { before: row.name },
  })
  return { changed: true }
}

export async function deleteBackgroundTag(
  tx: DbOrTx,
  id: string,
  actor: BackgroundTagActor
): Promise<{ deleted: true }> {
  const row = await lockTag(tx, id, actor)
  await tx.execute(sql`
    update backgrounds c set tags = array(
      select x from unnest(c.tags) with ordinality u(x, ord)
      where lower(x) <> lower(${row.name}) order by ord),
      updated_at = now()
    where exists (select 1 from unnest(c.tags) y where lower(y) = lower(${row.name}))`)
  await tx.delete(backgroundTags).where(eq(backgroundTags.id, row.id))
  await logActivity(tx, {
    actor: actor.activity,
    action: "background_tag.delete",
    target: { type: "background_tag", id: row.id, label: row.name },
  })
  return { deleted: true }
}
