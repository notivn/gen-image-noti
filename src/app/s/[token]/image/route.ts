// Image bytes of a share link: GET /s/<token>/image[?download=1] (.agents/references/share-links.md).
// The ONLY way a share link reaches a file: the normal auth-gated /api/media/<assetId> is never handed out and no asset
// id appears anywhere on the public side. On EVERY request (HEAD included - Next answers it with this GET handler) the
// link is re-checked exactly like the page (checkShareAccess: mode, session / unlock cookie, expiry, revoked, deleted
// image / batch, banned creator), then the item's CURRENT exported JPG is streamed (a later "Chèn logo" version shows up
// here too). Every refusal is the same bodiless 404. `no-store` so a revoked / expired link stops at once (no browser,
// proxy or CDN copy); Range requests are ignored (full 200, Accept-Ranges: none).
import { Readable } from "node:stream"

import { checkShareAccess } from "@/server/services/share-links"
import { shareCookieKey, shareViewer } from "@/server/share/request"
import { isWellFormedShareToken, safeShareFileName } from "@/server/share/token"
import { openAssetStream } from "@/server/storage/media-store"

export const dynamic = "force-dynamic"

const BASE_HEADERS: Record<string, string> = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "no-referrer",
  // no hotlinking from other sites (the image is only for this page / a direct visit)
  "Cross-Origin-Resource-Policy": "same-origin",
}

function gone() {
  return new Response(null, { status: 404, headers: BASE_HEADERS })
}

export async function GET(
  req: Request,
  ctx: { params: Promise<{ token: string }> }
) {
  const { token } = await ctx.params
  if (!isWellFormedShareToken(token)) return gone()
  const { access, share } = await checkShareAccess(
    token,
    await shareViewer(),
    shareCookieKey()
  )
  if (access !== "ok" || !share?.output) return gone()
  const opened = await openAssetStream(share.output)
  if (!opened) return gone()
  const download =
    share.link.allowDownload &&
    new URL(req.url).searchParams.get("download") === "1"
  const name = safeShareFileName(share.output.downloadName)
  return new Response(
    Readable.toWeb(opened.stream) as unknown as ReadableStream,
    {
      headers: {
        ...BASE_HEADERS,
        "Content-Type": "image/jpeg",
        "Content-Length": String(opened.size),
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`,
        "Accept-Ranges": "none",
      },
    }
  )
}
