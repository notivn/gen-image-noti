// Library organisation (Thư viện): custom batch name, shared folders ("Thư mục") and free-text tags ("Thẻ").
// Framework-free. Folders are shared by the whole team: everyone sees them and may file batches into them, anyone
// signed in may create one, only its creator or an admin may rename / delete it. Deleting a folder never deletes
// batches (generation_batches.folder_id ON DELETE SET NULL). Name / folder / tags of a batch change only by its owner
// or an admin (canManageBatch). Every change writes its activity log entry in the same transaction.
import { and, asc, count, desc, eq, isNull, ne, sql } from "drizzle-orm"

import { actorOf, logActivity } from "@/server/audit/activity"
import { db, withTx, type DbOrTx } from "@/server/db"
import {
  batchFolders,
  batchTags,
  generationBatches,
  user,
} from "@/server/db/schema"
import { getSetting } from "@/server/settings/app-settings"
import { library as t } from "@/lib/i18n/vi/library"
import {
  normalizeTags,
  type LibraryScope,
  type UpdateBatchInfoInput,
} from "@/lib/schemas/library"

import {
  batchVisibility,
  defaultScope,
  LibraryError,
  requireManagedBatch,
  tagsOfBatches,
  type LibraryActor,
  type LibraryViewer,
} from "./library"

export interface FolderView {
  id: string
  name: string
  createdBy: string | null
  createdByName: string | null
  /** batches in it that the viewer sees (visibility + scope of the list) */
  batchCount: number
  /** creator or admin: may rename / delete */
  canManage: boolean
}

export interface FolderList {
  folders: FolderView[]
  /** visible batches without a folder */
  unfiledCount: number
}

/** Creator or admin may rename / delete a folder. */
export function canManageFolder(
  viewer: LibraryViewer,
  createdBy: string | null
): boolean {
  return viewer.role === "admin" || (!!createdBy && createdBy === viewer.id)
}

async function visibleBatchesWhere(
  viewer: LibraryViewer,
  scope: LibraryScope | undefined,
  tx: DbOrTx
) {
  const visible =
    viewer.role === "admin"
      ? undefined
      : batchVisibility(viewer, await getSetting("team_can_view", tx))
  const effective = scope ?? defaultScope(viewer)
  return and(
    isNull(generationBatches.deletedAt),
    visible,
    effective === "mine" ? eq(generationBatches.ownerId, viewer.id) : undefined
  )
}

/** Every folder (A-Z, case-insensitive) with the number of batches the viewer sees in it under `scope`. */
export async function listFolders(
  viewer: LibraryViewer,
  opts: { scope?: LibraryScope } = {},
  tx: DbOrTx = db
): Promise<FolderList> {
  const folders = await tx
    .select({
      id: batchFolders.id,
      name: batchFolders.name,
      createdBy: batchFolders.createdBy,
      createdByName: user.name,
    })
    .from(batchFolders)
    .leftJoin(user, eq(user.id, batchFolders.createdBy))
    .orderBy(asc(sql`lower(${batchFolders.name})`), asc(batchFolders.id))
  const counts = await tx
    .select({ folderId: generationBatches.folderId, n: count() })
    .from(generationBatches)
    .where(await visibleBatchesWhere(viewer, opts.scope, tx))
    .groupBy(generationBatches.folderId)
  const byFolder = new Map(counts.map((c) => [c.folderId, c.n]))
  return {
    folders: folders.map((f) => ({
      ...f,
      batchCount: byFolder.get(f.id) ?? 0,
      canManage: canManageFolder(viewer, f.createdBy),
    })),
    unfiledCount: byFolder.get(null) ?? 0,
  }
}

/** Distinct tags (one spelling per lower-case form) of the batches the viewer may see, most used first. */
export async function listTagSuggestions(
  viewer: LibraryViewer,
  opts: { limit?: number } = {},
  tx: DbOrTx = db
): Promise<string[]> {
  const where = await visibleBatchesWhere(viewer, "all", tx)
  const n = count()
  const rows = await tx
    .select({ tag: sql<string>`min(${batchTags.tag})`, n })
    .from(batchTags)
    .innerJoin(generationBatches, eq(generationBatches.id, batchTags.batchId))
    .where(where)
    .groupBy(sql`lower(${batchTags.tag})`)
    .orderBy(desc(n), asc(sql`lower(${batchTags.tag})`))
    .limit(Math.max(1, Math.min(opts.limit ?? 200, 500)))
  return rows.map((r) => r.tag)
}

function isUniqueViolation(e: unknown): boolean {
  for (let cur: unknown = e, i = 0; cur && i < 5; i++) {
    if ((cur as { code?: unknown }).code === "23505") return true
    cur = (cur as { cause?: unknown }).cause
  }
  return false
}

async function folderNameTaken(
  name: string,
  exceptId: string | null,
  tx: DbOrTx
): Promise<boolean> {
  const [row] = await tx
    .select({ id: batchFolders.id })
    .from(batchFolders)
    .where(
      and(
        sql`lower(${batchFolders.name}) = lower(${name})`,
        exceptId ? ne(batchFolders.id, exceptId) : undefined
      )
    )
    .limit(1)
  return !!row
}

/** Create a shared folder (name already validated by folderNameSchema). */
export async function createFolder(
  actor: LibraryActor,
  name: string
): Promise<{ id: string; name: string }> {
  try {
    return await withTx(async (tx) => {
      if (await folderNameTaken(name, null, tx))
        throw new LibraryError("folder_exists", t.errors.folderExists)
      const [row] = await tx
        .insert(batchFolders)
        .values({ name, createdBy: actor.id })
        .returning({ id: batchFolders.id, name: batchFolders.name })
      await logActivity(tx, {
        actor: actorOf(actor),
        action: "batch_folder.create",
        target: { type: "batch_folder", id: row!.id, label: name },
      })
      return row!
    })
  } catch (e) {
    // two people creating the same name at once: the unique index decides
    if (isUniqueViolation(e))
      throw new LibraryError("folder_exists", t.errors.folderExists)
    throw e
  }
}

async function requireManagedFolder(
  actor: LibraryViewer,
  folderId: string,
  tx: DbOrTx
) {
  const [row] = await tx
    .select({
      id: batchFolders.id,
      name: batchFolders.name,
      createdBy: batchFolders.createdBy,
    })
    .from(batchFolders)
    .where(eq(batchFolders.id, folderId))
    .for("update")
    .limit(1)
  if (!row) throw new LibraryError("folder_not_found", t.errors.folderNotFound)
  if (!canManageFolder(actor, row.createdBy))
    throw new LibraryError("forbidden", t.errors.folderNotManageable)
  return row
}

export async function renameFolder(
  actor: LibraryActor,
  folderId: string,
  name: string
): Promise<{ id: string; name: string; changed: boolean }> {
  try {
    return await withTx(async (tx) => {
      const folder = await requireManagedFolder(actor, folderId, tx)
      if (folder.name === name) return { id: folder.id, name, changed: false }
      if (await folderNameTaken(name, folder.id, tx))
        throw new LibraryError("folder_exists", t.errors.folderExists)
      await tx
        .update(batchFolders)
        .set({ name })
        .where(eq(batchFolders.id, folder.id))
      await logActivity(tx, {
        actor: actorOf(actor),
        action: "batch_folder.rename",
        target: { type: "batch_folder", id: folder.id, label: name },
        metadata: { before: folder.name, after: name },
      })
      return { id: folder.id, name, changed: true }
    })
  } catch (e) {
    if (isUniqueViolation(e))
      throw new LibraryError("folder_exists", t.errors.folderExists)
    throw e
  }
}

/** Delete a folder; its batches (deleted ones included) become unfiled. Returns how many live batches moved out. */
export async function deleteFolder(
  actor: LibraryActor,
  folderId: string
): Promise<{ unfiled: number }> {
  return withTx(async (tx) => {
    const folder = await requireManagedFolder(actor, folderId, tx)
    const [n] = await tx
      .select({ n: count() })
      .from(generationBatches)
      .where(
        and(
          eq(generationBatches.folderId, folder.id),
          isNull(generationBatches.deletedAt)
        )
      )
    // ON DELETE SET NULL moves the batches out
    await tx.delete(batchFolders).where(eq(batchFolders.id, folder.id))
    await logActivity(tx, {
      actor: actorOf(actor),
      action: "batch_folder.delete",
      target: { type: "batch_folder", id: folder.id, label: folder.name },
      metadata: { batches: n?.n ?? 0 },
    })
    return { unfiled: n?.n ?? 0 }
  })
}

export interface BatchInfoChange {
  renamed: boolean
  moved: boolean
  retagged: boolean
}

/**
 * "Sửa thông tin lô": name (null = default title), folder (null = unfiled) and the full tag list (input already
 * validated by updateBatchInfoSchema). Only what changed is written and logged (batch.rename / batch.move / batch.tag).
 */
export async function updateBatchInfo(
  actor: LibraryActor,
  input: UpdateBatchInfoInput
): Promise<BatchInfoChange> {
  return withTx(async (tx) => {
    const batch = await requireManagedBatch(actor, input.batchId, tx)
    // lock the row: two saves at once must not interleave their tag rewrites
    await tx
      .select({ id: generationBatches.id })
      .from(generationBatches)
      .where(eq(generationBatches.id, batch.id))
      .for("update")
    let folderName: string | null = null
    if (input.folderId) {
      const [folder] = await tx
        .select({ id: batchFolders.id, name: batchFolders.name })
        .from(batchFolders)
        .where(eq(batchFolders.id, input.folderId))
        .for("key share")
        .limit(1)
      if (!folder)
        throw new LibraryError("folder_not_found", t.errors.folderNotFound)
      folderName = folder.name
    }
    const label = input.name ?? batch.templateName
    const actorInfo = actorOf(actor)
    const target = { type: "generation_batch", id: batch.id, label }
    const change: BatchInfoChange = {
      renamed: false,
      moved: false,
      retagged: false,
    }

    if ((batch.name ?? null) !== input.name) {
      change.renamed = true
      await logActivity(tx, {
        actor: actorInfo,
        action: "batch.rename",
        target,
        metadata: { before: batch.name, after: input.name },
      })
    }
    if ((batch.folderId ?? null) !== input.folderId) {
      change.moved = true
      const [before] = batch.folderId
        ? await tx
            .select({ name: batchFolders.name })
            .from(batchFolders)
            .where(eq(batchFolders.id, batch.folderId))
            .limit(1)
        : []
      await logActivity(tx, {
        actor: actorInfo,
        action: "batch.move",
        target,
        metadata: {
          before: batch.folderId
            ? { id: batch.folderId, name: before?.name ?? null }
            : null,
          after: input.folderId
            ? { id: input.folderId, name: folderName }
            : null,
        },
      })
    }
    if (change.renamed || change.moved) {
      await tx
        .update(generationBatches)
        .set({ name: input.name, folderId: input.folderId })
        .where(eq(generationBatches.id, batch.id))
    }

    const tags = normalizeTags(input.tags)
    const current = (await tagsOfBatches([batch.id], tx)).get(batch.id) ?? []
    const same =
      current.length === tags.length &&
      [...current].sort().join("\n") === [...tags].sort().join("\n")
    if (!same) {
      change.retagged = true
      await tx.delete(batchTags).where(eq(batchTags.batchId, batch.id))
      if (tags.length > 0)
        await tx
          .insert(batchTags)
          .values(tags.map((tag) => ({ batchId: batch.id, tag })))
      await logActivity(tx, {
        actor: actorInfo,
        action: "batch.tag",
        target,
        metadata: { before: current, after: tags },
      })
    }
    return change
  })
}
