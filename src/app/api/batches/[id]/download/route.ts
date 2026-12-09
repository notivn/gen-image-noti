// Zip download of a batch: GET /api/batches/<id>/download[?items=<itemId>,<itemId>] (architecture.md §6).
// Streams a STORE-mode zip (JPGs do not compress) built by yazl straight from the media files: the whole zip is never
// held in memory. Only exported output JPGs (current version: with logo when one is applied), never master / raw /
// thumbnails. File names are the camera-style names of the outputs, de-duplicated. Same visibility rule as the media
// route; 404 for anything the viewer may not see. Never cached.
import { Readable } from "node:stream"
import type { ReadStream } from "node:fs"
import { ZipFile } from "yazl"

import { parseItemIdsParam } from "@/lib/schemas/library"
import { getActiveSession } from "@/server/auth/session"
import { getDownloadEntries } from "@/server/services/library"
import { openAssetStream } from "@/server/storage/media-store"

export const dynamic = "force-dynamic"

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function empty(status: number) {
  return new Response(null, {
    status,
    headers: { "Cache-Control": "no-store" },
  })
}

/** RFC 6266 attachment header (the zip name is ASCII already; UTF-8 form kept for safety). */
function contentDisposition(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_")
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await getActiveSession()
  if (!session) return empty(401)
  const { id } = await ctx.params
  if (!UUID_RE.test(id)) return empty(404)
  const itemIds = parseItemIdsParam(new URL(req.url).searchParams.get("items"))
  if (itemIds === null) return empty(400)

  const found = await getDownloadEntries(
    session.user,
    id.toLowerCase(),
    itemIds
  )
  if (!found) return empty(404)

  // open every file first: a missing file is skipped instead of breaking the zip half-way
  const opened: {
    name: string
    mtime: Date
    stream: ReadStream
    size: number
  }[] = []
  for (const e of found.entries) {
    const file = await openAssetStream(e.assetId)
    if (file)
      opened.push({
        name: e.name,
        mtime: e.mtime,
        stream: file.stream,
        size: file.size,
      })
  }
  if (opened.length === 0) return empty(404)

  const zip = new ZipFile()
  for (const f of opened) {
    zip.addReadStream(f.stream, f.name, {
      compress: false,
      mtime: f.mtime,
      size: f.size,
    })
  }
  const totalSize = await new Promise<number>((resolve) => {
    ;(zip.end as unknown as (o: object, cb: (n: number) => void) => void)(
      {},
      (n: number) => resolve(n)
    )
  })

  const cleanup = () => {
    for (const f of opened) f.stream.destroy()
    ;(zip.outputStream as Readable).destroy()
  }
  req.signal.addEventListener("abort", cleanup, { once: true })

  const headers = new Headers({
    "Content-Type": "application/zip",
    "Content-Disposition": contentDisposition(found.zipName),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  })
  if (totalSize > 0) headers.set("Content-Length", String(totalSize))
  return new Response(
    Readable.toWeb(zip.outputStream as Readable) as unknown as ReadableStream,
    { headers }
  )
}
