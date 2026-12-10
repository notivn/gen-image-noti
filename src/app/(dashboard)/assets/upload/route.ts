// POST /assets/upload (multipart: file, kind=character|background|logo) - Kho uploads. Server actions are capped at
// 1 MB, phone photos are not, so files come through this route handler. Characters / backgrounds: any signed-in user
// (open-questions.md #4),
// sanitized like every upload (metadata stripped, max edge from settings). Logos: admins only, PNG/WebP/SVG -> trimmed
// PNG with alpha. Returns {assetId, width, height}; the preset / character row is created by a server action after.
// Always Cache-Control: no-store. (Lives under /assets because src/app/api/uploads belongs to the studio feature.)
import { getActiveSession } from "@/server/auth/session"
import { isCrossOriginRequest } from "@/server/net/origin"
import { safeErrorForLog } from "@/server/audit/safe-error"
import { UploadError } from "@/server/image/errors"
import {
  LOGO_UPLOAD_MAX_BYTES,
  LogoUploadError,
  prepareLogoUpload,
} from "@/server/image/logo-asset"
import { sanitizeUpload, UPLOAD_MAX_BYTES } from "@/server/image/upload"
import { getSetting } from "@/server/settings/app-settings"
import { saveAsset } from "@/server/storage/media-store"
import { assets as t } from "@/lib/i18n/vi/assets"

export const dynamic = "force-dynamic"

type ErrorCode = keyof typeof t.uploadErrors

function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  })
}

function error(code: ErrorCode, status: number) {
  return json({ error: t.uploadErrors[code], code }, status)
}

export async function POST(req: Request) {
  if (isCrossOriginRequest(req)) return error("forbidden", 403)
  const session = await getActiveSession()
  if (!session) return error("forbidden", 401)
  const { user } = session

  // cheap guard before buffering the body (multipart overhead included)
  const declared = Number(req.headers.get("content-length") ?? "0")
  if (declared > UPLOAD_MAX_BYTES + 64 * 1024) return error("too_large", 413)

  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return error("invalid_image", 400)
  }
  const kind = form.get("kind")
  const file = form.get("file")
  if (
    (kind !== "character" && kind !== "background" && kind !== "logo") ||
    !(file instanceof File)
  )
    return error("invalid_image", 400)
  if (kind === "logo" && user.role !== "admin") return error("forbidden", 403)

  const bytes = Buffer.from(await file.arrayBuffer())
  try {
    if (kind === "logo") {
      if (bytes.length > LOGO_UPLOAD_MAX_BYTES)
        return error("logo_too_large", 413)
      const logo = await prepareLogoUpload(bytes)
      const asset = await saveAsset({
        buffer: logo.buffer,
        kind: "logo",
        mime: logo.mime,
        width: logo.width,
        height: logo.height,
        ownerId: user.id,
      })
      return json({ assetId: asset.id, width: logo.width, height: logo.height })
    }
    const { maxUploadEdge } = await getSetting("image_processing")
    const clean = await sanitizeUpload(bytes, { maxEdge: maxUploadEdge })
    const asset = await saveAsset({
      buffer: clean.buffer,
      kind,
      mime: clean.mime,
      width: clean.width,
      height: clean.height,
      ownerId: user.id,
    })
    return json({ assetId: asset.id, width: clean.width, height: clean.height })
  } catch (e) {
    if (e instanceof LogoUploadError) return error(e.code, 400)
    if (e instanceof UploadError)
      return error(e.code, e.code === "too_large" ? 413 : 400)
    console.error("[assets/upload] failed:", safeErrorForLog(e))
    return error("generic", 500)
  }
}
