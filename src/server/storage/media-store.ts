// Media files + their `assets` rows. Atomic writes (tmp file + rename), sha256 recorded, soft delete (the
// media-cleanup job removes files later). Framework-free: web + worker.
//
//   const asset = await saveAsset({ buffer, kind: "output", mime: "image/jpeg", width, height, ownerId })
//   const { stream, asset } = await openAssetStream(asset.id)
import { createHash, randomUUID } from "node:crypto"
import { createReadStream, type ReadStream } from "node:fs"
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import { and, eq, isNull } from "drizzle-orm"

import { db, type DbOrTx } from "@/server/db"
import type { AssetKind } from "@/server/db/enums"
import { assets } from "@/server/db/schema"
import { mediaDir } from "@/server/env"

import {
  isStoredMime,
  newStoragePath,
  resolveStoragePath,
  tmpDir,
  type StoredMime,
} from "./paths"

export type Asset = typeof assets.$inferSelect

export interface SaveAssetInput {
  buffer: Buffer
  kind: AssetKind
  mime: StoredMime | (string & {})
  width?: number | null
  height?: number | null
  ownerId?: string | null
  /** file name offered on download (?download=1); sanitised */
  downloadName?: string | null
}

/** Keep a download name safe for Content-Disposition: no path parts, no control / quote characters, <= 120 chars. */
export function sanitizeDownloadName(
  name: string | null | undefined
): string | null {
  if (!name) return null
  const base = name.split(/[\\/]/).pop() ?? ""
  const clean = base
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f"<>|:*?]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120)
  return clean && clean !== "." && clean !== ".." ? clean : null
}

/** Write bytes to `abs` atomically: tmp file in MEDIA_DIR/.tmp, fsync'd by writeFile, then rename. */
export async function writeFileAtomic(
  abs: string,
  buffer: Buffer,
  root = mediaDir()
): Promise<void> {
  const tmp = path.join(tmpDir(root), `${randomUUID()}.part`)
  await mkdir(path.dirname(tmp), { recursive: true })
  await mkdir(path.dirname(abs), { recursive: true })
  try {
    await writeFile(tmp, buffer, { flag: "wx" })
    await rename(tmp, abs)
  } catch (e) {
    await rm(tmp, { force: true }).catch(() => {})
    throw e
  }
}

/**
 * Store a file and insert its `assets` row. The file is written first; if the insert fails the file is removed.
 * Pass `tx` to make the row part of a business transaction (the file then only becomes reachable on commit).
 */
export async function saveAsset(
  input: SaveAssetInput,
  tx: DbOrTx = db
): Promise<Asset> {
  if (!isStoredMime(input.mime))
    throw new Error(`saveAsset: unsupported mime ${input.mime}`)
  if (!input.buffer.length) throw new Error("saveAsset: empty file")
  const storagePath = newStoragePath(input.mime)
  const abs = resolveStoragePath(storagePath)
  await writeFileAtomic(abs, input.buffer)
  const sha256 = createHash("sha256").update(input.buffer).digest("hex")
  try {
    const [row] = await tx
      .insert(assets)
      .values({
        kind: input.kind,
        storagePath,
        mime: input.mime,
        width: input.width ?? null,
        height: input.height ?? null,
        bytes: input.buffer.length,
        sha256,
        ownerId: input.ownerId ?? null,
        downloadName: sanitizeDownloadName(input.downloadName),
      })
      .returning()
    return row!
  } catch (e) {
    await rm(abs, { force: true }).catch(() => {})
    throw e
  }
}

/** Live (not soft-deleted) asset row, or null. */
export async function getAsset(
  assetId: string,
  tx: DbOrTx = db
): Promise<Asset | null> {
  const [row] = await tx
    .select()
    .from(assets)
    .where(and(eq(assets.id, assetId), isNull(assets.deletedAt)))
    .limit(1)
  return row ?? null
}

/** Read stream of a live asset's file + its row; null when the row or the file is missing. */
export async function openAssetStream(
  assetOrId: string | Asset
): Promise<{ asset: Asset; stream: ReadStream; size: number } | null> {
  const asset =
    typeof assetOrId === "string" ? await getAsset(assetOrId) : assetOrId
  if (!asset || asset.deletedAt) return null
  const abs = resolveStoragePath(asset.storagePath)
  const st = await stat(abs).catch(() => null)
  if (!st?.isFile()) return null
  return { asset, stream: createReadStream(abs), size: st.size }
}

/** Read a live asset's bytes (worker: inputs of the pipeline / gateway). */
export async function readAssetBuffer(
  assetOrId: string | Asset
): Promise<Buffer | null> {
  const opened = await openAssetStream(assetOrId)
  if (!opened) return null
  const chunks: Buffer[] = []
  for await (const c of opened.stream) chunks.push(c as Buffer)
  return Buffer.concat(chunks)
}

/** Soft delete (deleted_at = now). The file stays until the media-cleanup job removes it. Returns true if a row changed. */
export async function deleteAsset(
  assetId: string,
  tx: DbOrTx = db
): Promise<boolean> {
  const rows = await tx
    .update(assets)
    .set({ deletedAt: new Date() })
    .where(and(eq(assets.id, assetId), isNull(assets.deletedAt)))
    .returning({ id: assets.id })
  return rows.length > 0
}

/** Remove the file of a (soft-deleted) asset from disk - used by the media-cleanup job only. */
export async function removeAssetFile(
  asset: Pick<Asset, "storagePath">
): Promise<void> {
  await rm(resolveStoragePath(asset.storagePath), { force: true })
}
