// Where media files live on disk. Every storage path is GENERATED here (YYYY/MM/<uuid>.<ext>) and never built from
// user input; resolving a stored path re-checks that it stays inside MEDIA_DIR (defence against a tampered row).
// Framework-free: web + worker. Only src/server/storage/** touches the media filesystem (AGENTS.md rule 7).
import { randomUUID } from "node:crypto"
import path from "node:path"

import { mediaDir } from "@/server/env"

/** mime -> file extension of the files we store (uploads are re-encoded, outputs are png/jpg/webp) */
export const MIME_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const
export type StoredMime = keyof typeof MIME_EXTENSIONS

export function isStoredMime(mime: string): mime is StoredMime {
  return Object.prototype.hasOwnProperty.call(MIME_EXTENSIONS, mime)
}

/** relative storage path: "2026/12/0193....jpg" (forward slashes, as stored in assets.storage_path) */
const STORAGE_PATH_RE =
  /^\d{4}\/(0[1-9]|1[0-2])\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/

export function isValidStoragePath(p: string): boolean {
  return STORAGE_PATH_RE.test(p)
}

/** New relative path for a file of `mime`, dated `now` (UTC). */
export function newStoragePath(mime: StoredMime, now = new Date()): string {
  const yyyy = String(now.getUTCFullYear())
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0")
  return `${yyyy}/${mm}/${randomUUID()}.${MIME_EXTENSIONS[mime]}`
}

/**
 * Absolute path of a stored file. Throws when the stored value is not one of our generated paths or would resolve
 * outside MEDIA_DIR.
 */
export function resolveStoragePath(
  storagePath: string,
  root = mediaDir()
): string {
  if (!isValidStoragePath(storagePath))
    throw new Error("storage: invalid storage path")
  const base = path.resolve(root)
  const abs = path.resolve(base, ...storagePath.split("/"))
  const rel = path.relative(base, abs)
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel))
    throw new Error("storage: path escapes the media directory")
  return abs
}

/** Directory for temporary files of atomic writes (same filesystem as the media, so rename() is atomic). */
export function tmpDir(root = mediaDir()): string {
  return path.join(path.resolve(root), ".tmp")
}
