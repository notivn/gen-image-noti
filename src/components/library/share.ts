"use client"
// Save / share finished images from the browser (product.md §4.4): on phones the Web Share API with files lets the
// user save straight into Ảnh / Photos or send to Zalo; elsewhere a normal download. Files fetched for a share are
// cached, because iOS Safari only allows navigator.share() during the tap: when the fetch took too long the share is
// refused (NotAllowedError) and a second tap shares the cached files at once.

export interface ShareImage {
  url: string
  name: string
}

const fileCache = new Map<string, File>()

/** true when this browser can share image files (most phones; not most desktops). */
export function canShareFiles(): boolean {
  if (
    typeof navigator === "undefined" ||
    typeof navigator.canShare !== "function"
  )
    return false
  try {
    return navigator.canShare({
      files: [new File([new Uint8Array(1)], "a.jpg", { type: "image/jpeg" })],
    })
  } catch {
    return false
  }
}

/** Start a normal download of one URL (same origin; the server sets the file name). */
export function triggerDownload(url: string, filename?: string): void {
  const a = document.createElement("a")
  a.href = url
  if (filename) a.download = filename
  a.rel = "noopener"
  document.body.appendChild(a)
  a.click()
  a.remove()
}

async function toFile(img: ShareImage): Promise<File> {
  const cached = fileCache.get(img.url)
  if (cached) return cached
  const res = await fetch(img.url, { credentials: "same-origin" })
  if (!res.ok) throw new Error(`fetch ${res.status}`)
  const blob = await res.blob()
  const file = new File([blob], img.name, { type: blob.type || "image/jpeg" })
  fileCache.set(img.url, file)
  return file
}

export type ShareOutcome = "shared" | "cancelled" | "retry" | "unsupported"

/**
 * Share images as files. "retry" = the browser refused because the tap expired while fetching (files are cached now,
 * ask the user to tap again); "unsupported" = fall back to a download.
 */
export async function shareImages(images: ShareImage[]): Promise<ShareOutcome> {
  if (!canShareFiles() || images.length === 0) return "unsupported"
  let files: File[]
  try {
    files = await Promise.all(images.map(toFile))
  } catch {
    return "unsupported"
  }
  if (!navigator.canShare({ files })) return "unsupported"
  try {
    await navigator.share({ files })
    return "shared"
  } catch (e) {
    const name = e instanceof DOMException ? e.name : ""
    if (name === "AbortError") return "cancelled"
    if (name === "NotAllowedError") return "retry"
    return "unsupported"
  }
}
