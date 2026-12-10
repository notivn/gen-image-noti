// Backgrounds of the Kho (product.md §4.7b, Kho -> Ảnh nền): a fixed scene the product and the person are placed into.
// Same rules as characters (services/characters.ts, kept in step by hand): 1-12 uploaded `background` assets (angles of
// one place; the first is the cover), rename / retag / change the photos, delete-or-hide. Staff may add backgrounds and
// edit / delete the ones they added (like characters, open-questions.md #4 "Tạm dùng"); admins all.
// Framework-free; every write takes the caller's transaction and writes its activity_log row in it.
import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm"

import type { ActivityActor } from "@/server/audit/activity"
import { logActivity } from "@/server/audit/activity"
import { UserFacingError } from "@/server/auth/errors"
import { db, type DbOrTx } from "@/server/db"
import {
  assets,
  backgroundImages,
  backgrounds,
  generationBatches,
  user,
} from "@/server/db/schema"
import { deleteAsset } from "@/server/storage/media-store"

import { upsertBackgroundTags } from "./background-tags"
import { assets as t } from "@/lib/i18n/vi/assets"
import type {
  CreateBackgroundInput,
  UpdateBackgroundInput,
} from "@/lib/schemas/assets"

export interface BackgroundImageItem {
  assetId: string
  width: number | null
  height: number | null
}

export interface BackgroundItem {
  id: string
  name: string
  tags: string[]
  /** cover photo = images[0] */
  assetId: string
  width: number | null
  height: number | null
  /** sample photos in order, cover first (at least the cover) */
  images: BackgroundImageItem[]
  createdBy: string | null
  createdByName: string | null
  createdAt: string
}

export interface BackgroundActor {
  id: string
  role: "admin" | "staff"
  activity: ActivityActor
}

export function canEditBackground(
  actor: { id: string; role: "admin" | "staff" },
  background: { createdBy: string | null }
): boolean {
  return actor.role === "admin" || background.createdBy === actor.id
}

/** Live sample photos of the given backgrounds, in order (cover first). */
export async function listBackgroundImages(
  backgroundIds: string[],
  tx: DbOrTx = db
): Promise<Map<string, BackgroundImageItem[]>> {
  const out = new Map<string, BackgroundImageItem[]>()
  if (!backgroundIds.length) return out
  const rows = await tx
    .select({
      backgroundId: backgroundImages.backgroundId,
      assetId: backgroundImages.assetId,
      width: assets.width,
      height: assets.height,
    })
    .from(backgroundImages)
    .innerJoin(assets, eq(assets.id, backgroundImages.assetId))
    .where(
      and(
        inArray(backgroundImages.backgroundId, backgroundIds),
        isNull(assets.deletedAt)
      )
    )
    .orderBy(
      asc(backgroundImages.backgroundId),
      asc(backgroundImages.position),
      asc(backgroundImages.createdAt)
    )
  for (const r of rows) {
    const list = out.get(r.backgroundId) ?? []
    list.push({ assetId: r.assetId, width: r.width, height: r.height })
    out.set(r.backgroundId, list)
  }
  return out
}

/** Visible backgrounds, newest first (hidden ones only matter to the batches that used them). */
export async function listBackgroundItems(
  tx: DbOrTx = db
): Promise<BackgroundItem[]> {
  const rows = await tx
    .select({
      id: backgrounds.id,
      name: backgrounds.name,
      tags: backgrounds.tags,
      assetId: backgrounds.assetId,
      width: assets.width,
      height: assets.height,
      createdBy: backgrounds.createdBy,
      createdByName: user.name,
      createdAt: backgrounds.createdAt,
    })
    .from(backgrounds)
    .innerJoin(assets, eq(assets.id, backgrounds.assetId))
    .leftJoin(user, eq(user.id, backgrounds.createdBy))
    .where(and(eq(backgrounds.hidden, false), isNull(assets.deletedAt)))
    .orderBy(desc(backgrounds.createdAt))
  const images = await listBackgroundImages(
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
 * Every id must be a live background upload of this user (admins: any background upload) that no background uses yet,
 * except `allowedBackgroundId`'s own photos (edit keeps them).
 */
async function assertUsableAssets(
  tx: DbOrTx,
  assetIds: string[],
  actor: BackgroundActor,
  allowedBackgroundId?: string
): Promise<void> {
  if (!assetIds.length) return
  const found = await tx
    .select({ id: assets.id, ownerId: assets.ownerId })
    .from(assets)
    .where(
      and(
        inArray(assets.id, assetIds),
        eq(assets.kind, "background"),
        isNull(assets.deletedAt)
      )
    )
  if (
    found.length !== new Set(assetIds).size ||
    found.some((a) => actor.role !== "admin" && a.ownerId !== actor.id)
  )
    throw new UserFacingError(t.backgrounds.assetInvalid)
  const takenBy = await tx
    .select({ backgroundId: backgroundImages.backgroundId })
    .from(backgroundImages)
    .where(inArray(backgroundImages.assetId, assetIds))
  const takenAsCover = await tx
    .select({ id: backgrounds.id })
    .from(backgrounds)
    .where(inArray(backgrounds.assetId, assetIds))
  const owners = [
    ...takenBy.map((r) => r.backgroundId),
    ...takenAsCover.map((r) => r.id),
  ]
  if (owners.some((id) => id !== allowedBackgroundId))
    throw new UserFacingError(t.backgrounds.assetInvalid)
}

async function insertImages(
  tx: DbOrTx,
  backgroundId: string,
  assetIds: string[]
): Promise<void> {
  await tx.insert(backgroundImages).values(
    assetIds.map((assetId, position) => ({
      backgroundId,
      assetId,
      position,
    }))
  )
}

export async function createBackground(
  tx: DbOrTx,
  input: CreateBackgroundInput,
  actor: BackgroundActor
): Promise<{ id: string }> {
  await assertUsableAssets(tx, input.assetIds, actor)
  const tags = await upsertBackgroundTags(tx, input.tags, actor.id)
  const [row] = await tx
    .insert(backgrounds)
    .values({
      name: input.name,
      tags,
      assetId: input.assetIds[0]!,
      createdBy: actor.id,
    })
    .returning({ id: backgrounds.id })
  await insertImages(tx, row!.id, input.assetIds)
  await logActivity(tx, {
    actor: actor.activity,
    action: "background.create",
    target: { type: "background", id: row!.id, label: input.name },
    metadata: { tags, images: input.assetIds.length },
  })
  return { id: row!.id }
}

async function lockBackground(tx: DbOrTx, id: string, actor: BackgroundActor) {
  const [row] = await tx
    .select()
    .from(backgrounds)
    .where(and(eq(backgrounds.id, id), eq(backgrounds.hidden, false)))
    .for("update")
    .limit(1)
  if (!row) throw new UserFacingError(t.backgrounds.notFound)
  if (!canEditBackground(actor, row))
    throw new UserFacingError(t.backgrounds.notOwner)
  return row
}

async function currentImageIds(tx: DbOrTx, backgroundId: string) {
  const rows = await tx
    .select({ assetId: backgroundImages.assetId })
    .from(backgroundImages)
    .where(eq(backgroundImages.backgroundId, backgroundId))
    .orderBy(asc(backgroundImages.position), asc(backgroundImages.createdAt))
  return rows.map((r) => r.assetId)
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i])

export async function updateBackground(
  tx: DbOrTx,
  input: UpdateBackgroundInput,
  actor: BackgroundActor
): Promise<{ changed: boolean }> {
  const row = await lockBackground(tx, input.id, actor)
  const before = await currentImageIds(tx, input.id)
  if (!before.length) before.push(row.assetId)
  const nextImages = input.assetIds ?? before
  const tags = await upsertBackgroundTags(tx, input.tags, actor.id)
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
      .delete(backgroundImages)
      .where(eq(backgroundImages.backgroundId, input.id))
    await insertImages(tx, input.id, nextImages)
  }
  await tx
    .update(backgrounds)
    .set({
      name: input.name,
      tags,
      assetId: nextImages[0]!,
      updatedAt: new Date(),
    })
    .where(eq(backgrounds.id, input.id))
  // a removed photo belongs to nobody any more (one background per upload): soft delete, media-cleanup removes it
  for (const id of removed) await deleteAsset(id, tx)
  await logActivity(tx, {
    actor: actor.activity,
    action: "background.update",
    target: { type: "background", id: input.id, label: input.name },
    metadata: {
      before: { name: row.name, tags: row.tags, images: before.length },
      ...(sameImages ? {} : { images: nextImages.length }),
    },
  })
  return { changed: true }
}

/** Hard delete (row + photos) when no batch used it; otherwise hide it from the Kho. */
export async function deleteBackground(
  tx: DbOrTx,
  id: string,
  actor: BackgroundActor
): Promise<{ result: "deleted" | "hidden" }> {
  const row = await lockBackground(tx, id, actor)
  const [used] = await tx
    .select({ n: count() })
    .from(generationBatches)
    .where(eq(generationBatches.backgroundId, id))
  if ((used?.n ?? 0) > 0) {
    await tx
      .update(backgrounds)
      .set({ hidden: true, updatedAt: new Date() })
      .where(eq(backgrounds.id, id))
    await logActivity(tx, {
      actor: actor.activity,
      action: "background.delete",
      target: { type: "background", id, label: row.name },
      metadata: { hidden: true, usedIn: used?.n ?? 0 },
    })
    return { result: "hidden" }
  }
  const photos = new Set([row.assetId, ...(await currentImageIds(tx, id))])
  await tx.delete(backgrounds).where(eq(backgrounds.id, id))
  for (const assetId of photos) await deleteAsset(assetId, tx)
  await logActivity(tx, {
    actor: actor.activity,
    action: "background.delete",
    target: { type: "background", id, label: row.name },
    metadata: { hidden: false },
  })
  return { result: "deleted" }
}
