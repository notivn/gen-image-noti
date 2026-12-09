// Browser side of POST /api/uploads: downscale big photos before sending (longest edge > maxEdge, keeps quality) and
// upload with progress (XMLHttpRequest: fetch has no upload progress). Messages are Vietnamese (studio.upload).
import { studio } from "@/lib/i18n/vi/studio"

export type UploadKind = "source" | "product" | "character" | "mask"

export interface UploadedImage {
  assetId: string
  width: number
  height: number
  /** /api/media/<id> */
  url: string
}

export class UploadClientError extends Error {
  readonly code: string
  constructor(message: string, code = "generic") {
    super(message)
    this.name = "UploadClientError"
    this.code = code
  }
}

/** Longest edge after downscaling to `maxEdge` (pure, tested). */
export function scaledSize(
  width: number,
  height: number,
  maxEdge: number
): { width: number; height: number; scaled: boolean } {
  const long = Math.max(width, height)
  if (long <= maxEdge || long <= 0) return { width, height, scaled: false }
  const k = maxEdge / long
  return {
    width: Math.max(1, Math.round(width * k)),
    height: Math.max(1, Math.round(height * k)),
    scaled: true,
  }
}

/**
 * Downscale in the browser when the photo is larger than `maxEdge` (the server would do it anyway; this saves upload
 * time on phones). Formats the browser cannot decode (HEIC on most browsers) go up unchanged: the server answers.
 */
export async function prepareImage(file: Blob, maxEdge: number): Promise<Blob> {
  if (typeof createImageBitmap !== "function") return file
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  } catch {
    return file
  }
  try {
    const size = scaledSize(bitmap.width, bitmap.height, maxEdge)
    if (!size.scaled) return file
    const canvas = document.createElement("canvas")
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext("2d")
    if (!ctx) return file
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(bitmap, 0, 0, size.width, size.height)
    const png = file.type === "image/png"
    const out = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, png ? "image/png" : "image/jpeg", 0.95)
    )
    return out ?? file
  } finally {
    bitmap.close()
  }
}

export function uploadImage(
  blob: Blob,
  kind: UploadKind,
  opts: {
    forAssetId?: string
    onProgress?: (pct: number) => void
    signal?: AbortSignal
    fileName?: string
  } = {}
): Promise<UploadedImage> {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append("kind", kind)
    if (opts.forAssetId) form.append("forAssetId", opts.forAssetId)
    form.append("file", blob, opts.fileName ?? `${kind}.bin`)
    const xhr = new XMLHttpRequest()
    xhr.open("POST", "/api/uploads")
    xhr.responseType = "json"
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && opts.onProgress)
        opts.onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)))
    }
    xhr.onload = () => {
      const body = xhr.response as
        | { assetId: string; width: number; height: number; thumbUrl: string }
        | { error?: string; code?: string }
        | null
      if (xhr.status >= 200 && xhr.status < 300 && body && "assetId" in body) {
        opts.onProgress?.(100)
        resolve({
          assetId: body.assetId,
          width: body.width,
          height: body.height,
          url: body.thumbUrl,
        })
        return
      }
      const err = body && "error" in body ? body : null
      reject(
        new UploadClientError(
          err?.error ?? studio.upload.errors.generic,
          err?.code ?? String(xhr.status)
        )
      )
    }
    xhr.onerror = () =>
      reject(new UploadClientError(studio.upload.failed, "network"))
    xhr.onabort = () =>
      reject(new UploadClientError(studio.upload.failed, "aborted"))
    opts.signal?.addEventListener("abort", () => xhr.abort(), { once: true })
    xhr.send(form)
  })
}
