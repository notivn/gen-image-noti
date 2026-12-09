// POST /api/uploads (multipart: file, kind = source|product|character|mask, forAssetId for masks). Signed-in users
// only; the file is sanitized and stored by src/server/generation/uploads.ts. Answers
// { assetId, width, height, thumbUrl } or { error (Vietnamese), code }. Always Cache-Control: no-store.
import { studio as t } from "@/lib/i18n/vi/studio"
import { safeErrorForLog } from "@/server/audit/safe-error"
import { consumeQuota } from "@/server/auth/quota"
import { getActiveSession } from "@/server/auth/session"
import { isCrossOriginRequest } from "@/server/net/origin"
import {
  isUploadKind,
  storeUpload,
  UploadRejected,
} from "@/server/generation/uploads"
import { UPLOAD_MAX_BYTES } from "@/server/image/upload"

export const dynamic = "force-dynamic"

/** multipart overhead allowance on top of the 15 MB file limit */
const MAX_BODY_BYTES = UPLOAD_MAX_BYTES + 512 * 1024

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** per user: uploads (photos + masks) per rolling 10 minutes */
const UPLOADS_PER_10_MIN = 120

function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  })
}

function reject(code: string, error: string, status: number) {
  return json({ error, code }, status)
}

export async function POST(req: Request) {
  if (isCrossOriginRequest(req))
    return reject("forbidden", t.upload.errors.unauthorized, 403)
  const session = await getActiveSession()
  if (!session) return reject("unauthorized", t.upload.errors.unauthorized, 401)
  const quota = await consumeQuota(
    "upload",
    session.user.id,
    UPLOADS_PER_10_MIN,
    10 * 60_000
  )
  if (!quota.allowed) return reject("too_many", t.upload.errors.too_many, 429)

  const declared = Number(req.headers.get("content-length") ?? 0)
  if (declared > MAX_BODY_BYTES)
    return reject("too_large", t.upload.errors.too_large, 413)

  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return reject("no_file", t.upload.errors.no_file, 400)
  }
  const file = form.get("file")
  const kind = form.get("kind")
  const forAssetId = form.get("forAssetId")
  if (!(file instanceof Blob) || file.size === 0)
    return reject("no_file", t.upload.errors.no_file, 400)
  if (file.size > UPLOAD_MAX_BYTES)
    return reject("too_large", t.upload.errors.too_large, 413)
  if (!isUploadKind(kind))
    return reject("bad_kind", t.upload.errors.bad_kind, 400)
  if (
    kind === "mask" &&
    (typeof forAssetId !== "string" || !UUID_RE.test(forAssetId))
  )
    return reject("bad_mask", t.upload.errors.bad_mask, 400)

  try {
    const stored = await storeUpload(
      {
        buffer: Buffer.from(await file.arrayBuffer()),
        kind,
        forAssetId: typeof forAssetId === "string" ? forAssetId : null,
      },
      { id: session.user.id, role: session.user.role }
    )
    return json(stored, 201)
  } catch (e) {
    if (e instanceof UploadRejected) return reject(e.code, e.message, e.status)
    console.error(`[uploads] failed: ${safeErrorForLog(e)}`)
    return reject("generic", t.upload.errors.generic, 500)
  }
}
