// Characters of the Kho (product.md §4.7): create from 1-12 uploaded `character` assets (sample poses; the first is the
// cover), rename / retag / change the photos, delete-or-hide. Staff may add characters (open-questions.md #4,
// "Tạm dùng") and edit / delete the ones they added; admins all.
// Framework-free; every write takes the caller's transaction and writes its activity_log row in it.
import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm"

import type { ActivityActor } from "@/server/audit/activity"
import { logActivity } from "@/server/audit/activity"
import { UserFacingError } from "@/server/auth/errors"
import { db, type DbOrTx } from "@/server/db"
import {
  assets,
  characterImages,
  characters,
  generationBatches,
  user,
} from "@/server/db/schema"
import { ensureCharactersSeeded } from "@/server/seed/characters-seed"
import { deleteAsset } from "@/server/storage/media-store"

import { upsertCharacterTags } from "./character-tags"
import { assets as t } from "@/lib/i18n/vi/assets"
import type {
  CreateCharacterInput,
  UpdateCharacterInput,
} from "@/lib/schemas/assets"

export interface CharacterImageItem {
  assetId: string
  width: number | null
  height: number | null
}

export interface CharacterItem {
  id: string
  name: string
  tags: string[]
  /** cover photo = images[0] */
  assetId: string
  width: number | null
  height: number | null
  /** sample photos in order, cover first (at least the cover) */
  images: CharacterImageItem[]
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

/** Live sample photos of the given characters, in order (cover first). */
export async function listCharacterImages(
  characterIds: string[],
  tx: DbOrTx = db
): Promise<Map<string, CharacterImageItem[]>> {
  const out = new Map<string, CharacterImageItem[]>()
  if (!characterIds.length) return out
  const rows = await tx
    .select({
      characterId: characterImages.characterId,
      assetId: characterImages.assetId,
      width: assets.width,
      height: assets.height,
    })
    .from(characterImages)
    .innerJoin(assets, eq(assets.id, characterImages.assetId))
    .where(
      and(
        inArray(characterImages.characterId, characterIds),
        isNull(assets.deletedAt)
      )
    )
    .orderBy(
      asc(characterImages.characterId),
      asc(characterImages.position),
      asc(characterImages.createdAt)
    )
  for (const r of rows) {
    const list = out.get(r.characterId) ?? []
    list.push({ assetId: r.assetId, width: r.width, height: r.height })
    out.set(r.characterId, list)
  }
  return out
}

/**
 * Visible characters, newest first (hidden ones only matter to the batches that used them). Outside a transaction it
 * first installs the starter characters of a fresh install (seed/characters.ts; once per process, never throws).
 */
export async function listCharacterItems(
  tx: DbOrTx = db
): Promise<CharacterItem[]> {
  if (tx === db) await ensureCharactersSeeded()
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
  const images = await listCharacterImages(
    rows.map((r) => r.id),
    tx
  )
  return rows.map((r) => {
    const list = images.get(r.id)
    return {
      ...r,
      images: list?.length
        ? list
        : [{ assetId: r.assetId, width: r.width, height: r.height }],
      createdAt: r.createdAt.toISOString(),
    }
  })
}

/**
 * Every id must be a live character upload of this user (admins: any character upload) that no character uses yet,
 * except `allowedCharacterId`'s own photos (edit keeps them).
 */
async function assertUsableAssets(
  tx: DbOrTx,
  assetIds: string[],
  actor: CharacterActor,
  allowedCharacterId?: string
): Promise<void> {
  if (!assetIds.length) return
  const found = await tx
    .select({ id: assets.id, ownerId: assets.ownerId })
    .from(assets)
    .where(
      and(
        inArray(assets.id, assetIds),
        eq(assets.kind, "character"),
        isNull(assets.deletedAt)
      )
    )
  if (
    found.length !== new Set(assetIds).size ||
    found.some((a) => actor.role !== "admin" && a.ownerId !== actor.id)
  )
    throw new UserFacingError(t.characters.assetInvalid)
  const takenBy = await tx
    .select({ characterId: characterImages.characterId })
    .from(characterImages)
    .where(inArray(characterImages.assetId, assetIds))
  const takenAsCover = await tx
    .select({ id: characters.id })
    .from(characters)
    .where(inArray(characters.assetId, assetIds))
  const owners = [
    ...takenBy.map((r) => r.characterId),
    ...takenAsCover.map((r) => r.id),
  ]
  if (owners.some((id) => id !== allowedCharacterId))
    throw new UserFacingError(t.characters.assetInvalid)
}

async function insertImages(
  tx: DbOrTx,
  characterId: string,
  assetIds: string[]
): Promise<void> {
  await tx.insert(characterImages).values(
    assetIds.map((assetId, position) => ({
      characterId,
      assetId,
      position,
    }))
  )
}

export async function createCharacter(
  tx: DbOrTx,
  input: CreateCharacterInput,
  actor: CharacterActor
): Promise<{ id: string }> {
  await assertUsableAssets(tx, input.assetIds, actor)
  const tags = await upsertCharacterTags(tx, input.tags, actor.id)
  const [row] = await tx
    .insert(characters)
    .values({
      name: input.name,
      tags,
      assetId: input.assetIds[0]!,
      createdBy: actor.id,
    })
    .returning({ id: characters.id })
  await insertImages(tx, row!.id, input.assetIds)
  await logActivity(tx, {
    actor: actor.activity,
    action: "character.create",
    target: { type: "character", id: row!.id, label: input.name },
    metadata: { tags, images: input.assetIds.length },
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

async function currentImageIds(tx: DbOrTx, characterId: string) {
  const rows = await tx
    .select({ assetId: characterImages.assetId })
    .from(characterImages)
    .where(eq(characterImages.characterId, characterId))
    .orderBy(asc(characterImages.position), asc(characterImages.createdAt))
  return rows.map((r) => r.assetId)
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i])

export async function updateCharacter(
  tx: DbOrTx,
  input: UpdateCharacterInput,
  actor: CharacterActor
): Promise<{ changed: boolean }> {
  const row = await lockCharacter(tx, input.id, actor)
  const before = await currentImageIds(tx, input.id)
  if (!before.length) before.push(row.assetId)
  const nextImages = input.assetIds ?? before
  const tags = await upsertCharacterTags(tx, input.tags, actor.id)
  const sameTags = sameList(row.tags, tags)
  const sameImages = sameList(before, nextImages)
  if (row.name === input.name && sameTags && sameImages)
    return { changed: false }

  let removed: string[] = []
  if (!sameImages) {
    const added = nextImages.filter((id) => !before.includes(id))
    removed = before.filter((id) => !nextImages.includes(id))
    await assertUsableAssets(tx, added, actor, input.id)
    await tx
      .delete(characterImages)
      .where(eq(characterImages.characterId, input.id))
    await insertImages(tx, input.id, nextImages)
  }
  await tx
    .update(characters)
    .set({
      name: input.name,
      tags,
      assetId: nextImages[0]!,
      updatedAt: new Date(),
    })
    .where(eq(characters.id, input.id))
  // a removed photo belongs to nobody any more (one character per upload): soft delete, media-cleanup removes it
  for (const id of removed) await deleteAsset(id, tx)
  await logActivity(tx, {
    actor: actor.activity,
    action: "character.update",
    target: { type: "character", id: input.id, label: input.name },
    metadata: {
      before: { name: row.name, tags: row.tags, images: before.length },
      ...(sameImages ? {} : { images: nextImages.length }),
    },
  })
  return { changed: true }
}

/** Hard delete (row + photos) when no batch used it; otherwise hide it from the Kho. */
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
  const photos = new Set([row.assetId, ...(await currentImageIds(tx, id))])
  await tx.delete(characters).where(eq(characters.id, id))
  for (const assetId of photos) await deleteAsset(assetId, tx)
  await logActivity(tx, {
    actor: actor.activity,
    action: "character.delete",
    target: { type: "character", id, label: row.name },
    metadata: { hidden: false },
  })
  return { result: "deleted" }
}
