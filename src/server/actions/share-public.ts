"use server"
// The ONE action an anonymous visitor may call: the password form of /s/<token>. Next checks the Origin of every server
// action (CSRF). Every attempt is rate-limited per link + client IP before the KDF runs (services/share-links.ts); a
// dead / unknown / non-password link answers the same generic sentence as the 404 page. On success the signed unlock
// cookie is set for this link's path only (src/server/share/request.ts). Nothing is logged: neither the token nor
// the password ever reach a log line.
import { cookies } from "next/headers"

import { fail, ok, type ActionResult } from "@/lib/action-result"
import { shareLinks as t } from "@/lib/i18n/vi/share-links"
import { unlockShareLinkSchema } from "@/lib/schemas/share-links"
import { getRequestMeta } from "@/server/audit/activity-log"
import { safeErrorForLog } from "@/server/audit/safe-error"
import { unlockShareLink } from "@/server/services/share-links"
import { shareCookieKey, unlockCookieOptions } from "@/server/share/request"
import { isWellFormedShareToken } from "@/server/share/token"
import { UNLOCK_COOKIE_NAME } from "@/server/share/unlock-cookie"

export async function unlockShareLinkAction(
  input: unknown
): Promise<ActionResult> {
  const parsed = unlockShareLinkSchema.safeParse(input)
  if (!parsed.success || !isWellFormedShareToken(parsed.data.token))
    return fail(t.public.goneDescription)
  const { token, password } = parsed.data
  try {
    const meta = await getRequestMeta()
    const res = await unlockShareLink(
      token,
      password,
      meta.ip,
      shareCookieKey()
    )
    if (!res.ok) {
      if (res.reason === "limited")
        return fail(t.public.limited(Math.ceil(res.retryAfterSec / 60)))
      if (res.reason === "wrong")
        return fail(t.public.wrong, { password: t.public.wrong })
      return fail(t.public.goneDescription)
    }
    ;(await cookies()).set(
      UNLOCK_COOKIE_NAME,
      res.cookieValue,
      unlockCookieOptions(token, res.expires)
    )
    return ok(undefined)
  } catch (e) {
    // safeErrorForLog strips query params and redacts /s/<token> paths (redact.ts)
    console.error(`[share.unlock] unexpected error: ${safeErrorForLog(e)}`)
    return fail(t.public.goneDescription)
  }
}
