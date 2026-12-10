// Studio uploads (POST /api/uploads): sanitize (real format sniffed by sharp, metadata stripped, downscaled to the
// configured max edge) and store as an asset owned by the uploader. Masks are normalised to exactly the size of the
// photo they were painted on (`forAssetId`, which must belong to the same user). Framework-free (route + tests).
import { studio as t } from "@/lib/i18n/vi/studio"
import { UploadError, type UploadErrorCode } from "@/server/image/errors"
import {
  sanitizeMask,
  sanitizeUpload,
  UPLOAD_MAX_BYTES,
} from "@/server/image/upload"
import { getSetting } from "@/server/settings/app-settings"
import { getAsset, saveAsset } from "@/server/storage/media-store"

export const UPLOAD_KINDS = [
  "source",
  "product",
  "character",
  "background",
  "mask",
] as const
export type UploadKind = (typeof UPLOAD_KINDS)[number]

export function isUploadKind(v: unknown): v is UploadKind {
  return (
    typeof v === "string" && (UPLOAD_KINDS as readonly string[]).includes(v)
  )
}

export interface UploadOwner {
  id: string
  role: "admin" | "staff"
}

export interface StoredUpload {
  assetId: string
  width: number
  height: number
  /** /api/media/<id> (uploads have no separate thumbnail: they are already <= max edge) */
  thumbUrl: string
}

export type UploadFailureCode =
  UploadErrorCode | "no_file" | "bad_kind" | "bad_mask"

/** Error of a rejected upload: `code` + Vietnamese message + HTTP status for the route. */
export class UploadRejected extends Error {
  readonly code: UploadFailureCode
  readonly status: number
  constructor(code: UploadFailureCode, status = 400) {
    super(t.upload.errors[code])
    this.name = "UploadRejected"
    this.code = code
    this.status = status
  }
}

const STATUS: Record<UploadErrorCode, number> = {
  too_large: 413,
  unsupported_format: 415,
  heic_unsupported: 415,
  invalid_image: 400,
}

export async function storeUpload(
  input: { buffer: Buffer; kind: UploadKind; forAssetId?: string | null },
  owner: UploadOwner
): Promise<StoredUpload> {
  if (input.buffer.length === 0) throw new UploadRejected("no_file")
  if (input.buffer.length > UPLOAD_MAX_BYTES)
    throw new UploadRejected("too_large", 413)
  try {
    if (input.kind === "mask") {
      const base = input.forAssetId ? await getAsset(input.forAssetId) : null
      if (
        !base ||
        !base.width ||
        !base.height ||
        !["source", "product"].includes(base.kind) ||
        (owner.role !== "admin" && base.ownerId !== owner.id)
      )
        throw new UploadRejected("bad_mask")
      const png = await sanitizeMask(input.buffer, base.width, base.height)
      const asset = await saveAsset({
        buffer: png,
        kind: "mask",
        mime: "image/png",
        width: base.width,
        height: base.height,
        ownerId: owner.id,
      })
      return {
        assetId: asset.id,
        width: base.width,
        height: base.height,
        thumbUrl: `/api/media/${asset.id}`,
      }
    }
    const { maxUploadEdge } = await getSetting("image_processing")
    const clean = await sanitizeUpload(input.buffer, { maxEdge: maxUploadEdge })
    const asset = await saveAsset({
      buffer: clean.buffer,
      kind: input.kind,
      mime: clean.mime,
      width: clean.width,
      height: clean.height,
      ownerId: owner.id,
    })
    return {
      assetId: asset.id,
      width: clean.width,
      height: clean.height,
      thumbUrl: `/api/media/${asset.id}`,
    }
  } catch (e) {
    if (e instanceof UploadRejected) throw e
    if (e instanceof UploadError)
      throw new UploadRejected(e.code, STATUS[e.code])
    throw e
  }
}
