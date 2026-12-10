// Catalog of character labels (Kho -> Nhân vật -> Quản lý nhãn). characters.tags keeps the names (what the prompt and
// the filters read); this table is the list users tick from. Anyone signed in may add labels (like characters,
// open-questions.md #4 "Tạm dùng"); renaming / deleting rewrites every character, so it is admin only.
// Labels are compared case-insensitively; the catalog spelling wins. Framework-free; writes take the caller's tx.
import { asc, eq, sql } from "drizzle-orm"

import type { ActivityActor } from "@/server/audit/activity"
import { logActivity } from "@/server/audit/activity"
import { UserFacingError } from "@/server/auth/errors"
import { db, type DbOrTx } from "@/server/db"
import { characterTags, characters } from "@/server/db/schema"
import { assets as t } from "@/lib/i18n/vi/assets"

export interface CharacterTagItem {
  id: string
  name: string
  /** visible characters carrying it */
  count: number
}

export interface CharacterTagActor {
  id: string
  role: "admin" | "staff"
  activity: ActivityActor
}

/** Catalog, alphabetical (Vietnamese collation is not guaranteed: lower-case byte order), with usage counts. */
export async function listCharacterTags(
  tx: DbOrTx = db
): Promise<CharacterTagItem[]> {
  const rows = await tx
    .select({
      id: characterTags.id,
      name: characterTags.name,
      count: sql<number>`(select count(*)::int from ${characters} c
        where not c.hidden
          and exists (select 1 from unnest(c.tags) x where lower(x) = lower("character_tags"."name")))`,
    })
    .from(characterTags)
    .orderBy(asc(sql`lower(${characterTags.name})`))
  return rows.map((r) => ({ ...r, count: Number(r.count) || 0 }))
}

/**
 * Catalog spelling for each label (case-insensitive match), new ones inserted. Returns the labels to store, in the
 * input order. Used by createCharacter / updateCharacter so a typed label joins the list.
 */
export async function upsertCharacterTags(
  tx: DbOrTx,
  names: readonly string[],
  actorId: string | null
): Promise<string[]> {
  const clean = names.map((n) => n.replace(/\s+/g, " ").trim()).filter(Boolean)
  if (!clean.length) return []
  await tx
    .insert(characterTags)
    .values(clean.map((name) => ({ name, createdBy: actorId })))
    .onConflictDoNothing()
  const rows = await tx
    .select({ name: characterTags.name })
    .from(characterTags)
    .where(
      sql`lower(${characterTags.name}) in (${sql.join(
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

export async function createCharacterTags(
  tx: DbOrTx,
  names: readonly string[],
  actor: CharacterTagActor
): Promise<{ created: number }> {
  const before = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(characterTags)
  const stored = await upsertCharacterTags(tx, names, actor.id)
  const after = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(characterTags)
  const created = Number(after[0]?.n ?? 0) - Number(before[0]?.n ?? 0)
  if (created > 0)
    await logActivity(tx, {
      actor: actor.activity,
      action: "character_tag.create",
      target: { type: "character_tag", id: null, label: stored.join(", ") },
      metadata: { names: stored },
    })
  return { created }
}

async function lockTag(tx: DbOrTx, id: string, actor: CharacterTagActor) {
  if (actor.role !== "admin") throw new UserFacingError(t.tags.adminOnly)
  const [row] = await tx
    .select()
    .from(characterTags)
    .where(eq(characterTags.id, id))
    .for("update")
    .limit(1)
  if (!row) throw new UserFacingError(t.tags.notFound)
  return row
}

export async function renameCharacterTag(
  tx: DbOrTx,
  input: { id: string; name: string },
  actor: CharacterTagActor
): Promise<{ changed: boolean }> {
  const row = await lockTag(tx, input.id, actor)
  const name = input.name.replace(/\s+/g, " ").trim()
  if (name === row.name) return { changed: false }
  const [clash] = await tx
    .select({ id: characterTags.id })
    .from(characterTags)
    .where(
      sql`lower(${characterTags.name}) = lower(${name}) and ${characterTags.id} <> ${row.id}`
    )
    .limit(1)
  if (clash) throw new UserFacingError(t.tags.exists(name))
  await tx
    .update(characterTags)
    .set({ name })
    .where(eq(characterTags.id, row.id))
  // every character carrying the old label (any case) gets the new spelling, order kept
  await tx.execute(sql`
    update characters c set tags = array(
      select case when lower(x) = lower(${row.name}) then ${name} else x end
      from unnest(c.tags) with ordinality u(x, ord) order by ord),
      updated_at = now()
    where exists (select 1 from unnest(c.tags) y where lower(y) = lower(${row.name}))`)
  await logActivity(tx, {
    actor: actor.activity,
    action: "character_tag.rename",
    target: { type: "character_tag", id: row.id, label: name },
    metadata: { before: row.name },
  })
  return { changed: true }
}

export async function deleteCharacterTag(
  tx: DbOrTx,
  id: string,
  actor: CharacterTagActor
): Promise<{ deleted: true }> {
  const row = await lockTag(tx, id, actor)
  await tx.execute(sql`
    update characters c set tags = array(
      select x from unnest(c.tags) with ordinality u(x, ord)
      where lower(x) <> lower(${row.name}) order by ord),
      updated_at = now()
    where exists (select 1 from unnest(c.tags) y where lower(y) = lower(${row.name}))`)
  await tx.delete(characterTags).where(eq(characterTags.id, row.id))
  await logActivity(tx, {
    actor: actor.activity,
    action: "character_tag.delete",
    target: { type: "character_tag", id: row.id, label: row.name },
  })
  return { deleted: true }
}
