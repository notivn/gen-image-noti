// Characters of the Kho (product.md §4.7): create from an uploaded `character` asset, rename / retag, delete-or-hide.
// Staff may add characters (open-questions.md #4, "Tạm dùng") and edit / delete the ones they added; admins all.
// Framework-free; every write takes the caller's transaction and writes its activity_log row in it.
import { and, count, desc, eq, isNull } from "drizzle-orm"

import type { ActivityActor } from "@/server/audit/activity"
import { logActivity } from "@/server/audit/activity"
import { UserFacingError } from "@/server/auth/errors"
import { db, type DbOrTx } from "@/server/db"
import { assets, characters, generationBatches, user } from "@/server/db/schema"
import { deleteAsset } from "@/server/storage/media-store"
import { assets as t } from "@/lib/i18n/vi/assets"
import type {
  CreateCharacterInput,
  UpdateCharacterInput,
} from "@/lib/schemas/assets"

export interface CharacterItem {
  id: string
  name: string
  tags: string[]
  assetId: string
  width: number | null
  height: number | null
  createdBy: string | null
  createdByName: string | null
  createdAt: string
}

export interface CharacterActor {
  id: string
  role: "admin" | "staff"
  activity: ActivityActor
}

export function canEditCharacter(
  actor: { id: string; role: "admin" | "staff" },
  character: { createdBy: string | null }
): boolean {
  return actor.role === "admin" || character.createdBy === actor.id
}

/** Visible characters, newest first (hidden ones only matter to the batches that used them). */
export async function listCharacterItems(
  tx: DbOrTx = db
): Promise<CharacterItem[]> {
  const rows = await tx
    .select({
      id: characters.id,
      name: characters.name,
      tags: characters.tags,
      assetId: characters.assetId,
      width: assets.width,
      height: assets.height,
      createdBy: characters.createdBy,
      createdByName: user.name,
      createdAt: characters.createdAt,
    })
    .from(characters)
    .innerJoin(assets, eq(assets.id, characters.assetId))
    .leftJoin(user, eq(user.id, characters.createdBy))
    .where(and(eq(characters.hidden, false), isNull(assets.deletedAt)))
    .orderBy(desc(characters.createdAt))
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))
}

export async function createCharacter(
  tx: DbOrTx,
  input: CreateCharacterInput,
  actor: CharacterActor
): Promise<{ id: string }> {
  // the asset must be a live character upload of this user (admins: any character upload) not used yet
  const [asset] = await tx
    .select({ id: assets.id, ownerId: assets.ownerId })
    .from(assets)
    .where(
      and(
        eq(assets.id, input.assetId),
        eq(assets.kind, "character"),
        isNull(assets.deletedAt)
      )
    )
    .limit(1)
  if (!asset || (actor.role !== "admin" && asset.ownerId !== actor.id))
    throw new UserFacingError(t.characters.assetInvalid)
  const [taken] = await tx
    .select({ n: count() })
    .from(characters)
    .where(eq(characters.assetId, input.assetId))
  if ((taken?.n ?? 0) > 0) throw new UserFacingError(t.characters.assetInvalid)
  const [row] = await tx
    .insert(characters)
    .values({
      name: input.name,
      tags: input.tags,
      assetId: input.assetId,
      createdBy: actor.id,
    })
    .returning({ id: characters.id })
  await logActivity(tx, {
    actor: actor.activity,
    action: "character.create",
    target: { type: "character", id: row!.id, label: input.name },
    metadata: { tags: input.tags },
  })
  return { id: row!.id }
}

async function lockCharacter(tx: DbOrTx, id: string, actor: CharacterActor) {
  const [row] = await tx
    .select()
    .from(characters)
    .where(and(eq(characters.id, id), eq(characters.hidden, false)))
    .for("update")
    .limit(1)
  if (!row) throw new UserFacingError(t.characters.notFound)
  if (!canEditCharacter(actor, row))
    throw new UserFacingError(t.characters.notOwner)
  return row
}

export async function updateCharacter(
  tx: DbOrTx,
  input: UpdateCharacterInput,
  actor: CharacterActor
): Promise<{ changed: boolean }> {
  const row = await lockCharacter(tx, input.id, actor)
  const sameTags =
    row.tags.length === input.tags.length &&
    row.tags.every((tag, i) => tag === input.tags[i])
  if (row.name === input.name && sameTags) return { changed: false }
  await tx
    .update(characters)
    .set({ name: input.name, tags: input.tags, updatedAt: new Date() })
    .where(eq(characters.id, input.id))
  await logActivity(tx, {
    actor: actor.activity,
    action: "character.update",
    target: { type: "character", id: input.id, label: input.name },
    metadata: { before: { name: row.name, tags: row.tags } },
  })
  return { changed: true }
}

/** Hard delete (row + asset) when no batch used it; otherwise hide it from the Kho. */
export async function deleteCharacter(
  tx: DbOrTx,
  id: string,
  actor: CharacterActor
): Promise<{ result: "deleted" | "hidden" }> {
  const row = await lockCharacter(tx, id, actor)
  const [used] = await tx
    .select({ n: count() })
    .from(generationBatches)
    .where(eq(generationBatches.characterId, id))
  if ((used?.n ?? 0) > 0) {
    await tx
      .update(characters)
      .set({ hidden: true, updatedAt: new Date() })
      .where(eq(characters.id, id))
    await logActivity(tx, {
      actor: actor.activity,
      action: "character.delete",
      target: { type: "character", id, label: row.name },
      metadata: { hidden: true, usedIn: used?.n ?? 0 },
    })
    return { result: "hidden" }
  }
  await tx.delete(characters).where(eq(characters.id, id))
  await deleteAsset(row.assetId, tx)
  await logActivity(tx, {
    actor: actor.activity,
    action: "character.delete",
    target: { type: "character", id, label: row.name },
    metadata: { hidden: false },
  })
  return { result: "deleted" }
}
