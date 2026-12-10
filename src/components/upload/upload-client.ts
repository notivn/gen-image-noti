// Browser side of POST /api/uploads: downscale big photos and re-encode iPhone HEIC to JPEG before sending (longest
// edge > maxEdge, keeps quality) and upload with progress, cancel and a timeout (XMLHttpRequest: fetch has no upload
// progress). Messages are Vietnamese (studio.upload).
import { studio } from "@/lib/i18n/vi/studio"

export type UploadKind =
  "source" | "product" | "character" | "background" | "mask"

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

/** What file pickers accept. HEIC/HEIF is left out on purpose: iOS then hands over a JPEG copy of the photo. */
export const UPLOAD_ACCEPT = "image/jpeg,image/png,image/webp"

/** iPhone HEIC/HEIF photo (by MIME type or, when the browser gives none, by file name). */
export function isHeicFile(file: Blob & { name?: string }): boolean {
  if (/^image\/hei[cf](-sequence)?$/i.test(file.type)) return true
  return !file.type && /\.hei[cf]$/i.test(file.name ?? "")
}

/** Free a temporary canvas right away (iOS keeps canvas memory until GC and caps the total). */
function releaseCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0
  canvas.height = 0
}

/**
 * Prepare a photo for POST /api/uploads in the browser:
 * - larger than `maxEdge` on the long edge: downscaled (JPEG 0.95, PNG stays PNG) - the server would do it anyway,
 *   this saves upload time on phones;
 * - HEIC/HEIF: re-encoded to JPEG whenever this browser can decode it (Safari), even when small enough;
 * - anything the browser cannot decode (HEIC on most desktop browsers) goes up unchanged: the server answers.
 * Kho character uploads reuse it the same way: `await prepareImage(file, maxEdge)`.
 */
export async function prepareImage(
  file: Blob & { name?: string },
  maxEdge: number
): Promise<Blob> {
  if (typeof createImageBitmap !== "function") return file
  const heic = isHeicFile(file)
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  } catch {
    return file
  }
  const canvas = document.createElement("canvas")
  try {
    const size = scaledSize(bitmap.width, bitmap.height, maxEdge)
    if (!size.scaled && !heic) return file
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
    releaseCanvas(canvas)
  }
}

/** File name to send with a prepared blob (a HEIC re-encoded to JPEG gets a .jpg name). */
export function uploadFileName(
  original: string | undefined,
  prepared: Blob,
  fallback: string
): string {
  const name = original || fallback
  if (prepared.type === "image/jpeg" && /\.hei[cf]$/i.test(name))
    return name.replace(/\.hei[cf]$/i, ".jpg")
  return name
}

/** Upload timeout (a stalled phone connection must not leave the form blocked forever). */
export const UPLOAD_TIMEOUT_MS = 180_000

export function uploadImage(
  blob: Blob,
  kind: UploadKind,
  opts: {
    forAssetId?: string
    onProgress?: (pct: number) => void
    signal?: AbortSignal
    fileName?: string
    /** ms, default UPLOAD_TIMEOUT_MS */
    timeout?: number
  } = {}
): Promise<UploadedImage> {
  return new Promise((resolve, reject) => {
    // cancelled before anything was sent (e.g. while the photo was being prepared)
    if (opts.signal?.aborted) {
      reject(new UploadClientError(studio.upload.canceled, "aborted"))
      return
    }
    const form = new FormData()
    form.append("kind", kind)
    if (opts.forAssetId) form.append("forAssetId", opts.forAssetId)
    form.append("file", blob, opts.fileName ?? `${kind}.bin`)
    const xhr = new XMLHttpRequest()
    xhr.open("POST", "/api/uploads")
    xhr.responseType = "json"
    xhr.timeout = opts.timeout ?? UPLOAD_TIMEOUT_MS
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
      reject(new UploadClientError(studio.upload.canceled, "aborted"))
    xhr.ontimeout = () =>
      reject(new UploadClientError(studio.upload.timeout, "timeout"))
    opts.signal?.addEventListener("abort", () => xhr.abort(), { once: true })
    xhr.send(form)
  })
}
