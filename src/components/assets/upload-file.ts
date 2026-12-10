// Browser helpers of the Kho: upload a character / logo file to POST /assets/upload (XHR for upload progress) and
// downscale a test image in the browser before it goes into a server action (1 MB body limit).
import { assets as t } from "@/lib/i18n/vi/assets"

export interface UploadedAsset {
  assetId: string
  width: number
  height: number
}

export class UploadFailure extends Error {
  constructor(message: string) {
    super(message)
    this.name = "UploadFailure"
  }
}

export function uploadKhoFile(
  file: File,
  kind: "character" | "background" | "logo",
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<UploadedAsset> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("POST", "/assets/upload")
    xhr.responseType = "json"
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress)
        onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)))
    }
    xhr.onload = () => {
      const body = xhr.response as
        (Partial<UploadedAsset> & { error?: string }) | null
      if (xhr.status >= 200 && xhr.status < 300 && body?.assetId) {
        onProgress?.(100)
        resolve({
          assetId: body.assetId,
          width: body.width ?? 1,
          height: body.height ?? 1,
        })
      } else {
        reject(new UploadFailure(body?.error ?? t.uploadErrors.generic))
      }
    }
    xhr.onerror = () => reject(new UploadFailure(t.uploadErrors.network))
    xhr.onabort = () => reject(new UploadFailure(t.uploadErrors.network))
    signal?.addEventListener("abort", () => xhr.abort(), { once: true })
    const form = new FormData()
    form.set("kind", kind)
    form.set("file", file)
    xhr.send(form)
  })
}

/** Decode an image file and re-encode it as JPEG with its longest edge <= maxEdge (EXIF orientation applied). */
export async function downscaleImage(
  file: Blob,
  maxEdge = 1600,
  quality = 0.86
): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  })
  try {
    const ratio = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
    const w = Math.max(1, Math.round(bitmap.width * ratio))
    const h = Math.max(1, Math.round(bitmap.height * ratio))
    const canvas = document.createElement("canvas")
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new UploadFailure(t.uploadErrors.invalid_image)
    ctx.drawImage(bitmap, 0, 0, w, h)
    const blob = await new Promise<Blob | null>((res) =>
      canvas.toBlob(res, "image/jpeg", quality)
    )
    if (!blob) throw new UploadFailure(t.uploadErrors.invalid_image)
    return { blob, width: w, height: h }
  } finally {
    bitmap.close()
  }
}

export function mediaUrl(assetId: string): string {
  return `/api/media/${assetId}`
}
