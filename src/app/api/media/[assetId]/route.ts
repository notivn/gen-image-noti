// Serve a stored file: GET /api/media/<assetId>[?download=1]. Signed-in users only, permission per
// src/server/services/media-access.ts. Files are immutable (a new version = a new asset id), so the browser may cache
// them privately for a year. 404 for missing / deleted / forbidden (no existence oracle).
import { Readable } from "node:stream"

import { getActiveSession } from "@/server/auth/session"
import { canViewAssetNow } from "@/server/services/media-access"
import { getAsset, openAssetStream } from "@/server/storage/media-store"

export const dynamic = "force-dynamic"

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function notFound(status = 404) {
  return new Response(null, {
    status,
    headers: { "Cache-Control": "no-store" },
  })
}

/** RFC 6266 attachment header with an ASCII fallback + UTF-8 name */
function contentDisposition(name: string): string {
  const ascii = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_")
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

export async function GET(
  req: Request,
  ctx: { params: Promise<{ assetId: string }> }
) {
  const session = await getActiveSession()
  if (!session) return notFound(401)
  const { assetId } = await ctx.params
  if (!UUID_RE.test(assetId)) return notFound()
  const asset = await getAsset(assetId)
  if (!asset) return notFound()
  if (!(await canViewAssetNow(session.user, asset))) return notFound()
  const opened = await openAssetStream(asset)
  if (!opened) return notFound()

  const headers = new Headers({
    "Content-Type": asset.mime,
    "Content-Length": String(opened.size),
    "Cache-Control": "private, max-age=86400",
    "X-Content-Type-Options": "nosniff",
  })
  if (new URL(req.url).searchParams.get("download") === "1") {
    const ext = asset.storagePath.split(".").pop() ?? "bin"
    headers.set(
      "Content-Disposition",
      contentDisposition(asset.downloadName ?? `gen-image-${asset.id}.${ext}`)
    )
  }
  return new Response(
    Readable.toWeb(opened.stream) as unknown as ReadableStream,
    { headers }
  )
}
