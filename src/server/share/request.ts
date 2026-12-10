// Request-side glue of the share links (web only): the visitor of /s/<token> (app session? unlock cookie?), the HMAC
// key of the unlock cookies and the cookie attributes. The page, the image route and the unlock action all use these,
// so the three agree on every check.
import "server-only"
import { cookies } from "next/headers"

import { getSession } from "@/server/auth/session"
import { appBaseUrl, webEnv } from "@/server/env"

import { sharePath } from "./token"
import { UNLOCK_COOKIE_NAME, unlockCookieKey } from "./unlock-cookie"

let cachedKey: { secret: string; key: Buffer } | undefined

/** HMAC key of the unlock cookies (derived from BETTER_AUTH_SECRET; rotating the secret signs every visitor out). */
export function shareCookieKey(): Buffer {
  const secret = webEnv().BETTER_AUTH_SECRET
  if (cachedKey?.secret !== secret)
    cachedKey = { secret, key: unlockCookieKey(secret) }
  return cachedKey.key
}

/** The visitor: a valid app session (any role, not banned) + the raw unlock cookie sent for this link's path. */
export async function shareViewer(): Promise<{
  signedIn: boolean
  unlockCookie: string | null
}> {
  const [session, jar] = await Promise.all([getSession(), cookies()])
  return {
    signedIn: !!session,
    unlockCookie: jar.get(UNLOCK_COOKIE_NAME)?.value ?? null,
  }
}

/** Attributes of the unlock cookie: only sent to this link's page + image, never readable by scripts. */
export function unlockCookieOptions(token: string, expires: Date) {
  return {
    httpOnly: true,
    secure: appBaseUrl().startsWith("https://"),
    sameSite: "lax" as const,
    path: sharePath(token),
    expires,
  }
}

/** Login page that comes back to this share page afterwards (a relative path: no open redirect). */
export function shareLoginUrl(token: string): string {
  return `/login?next=${encodeURIComponent(sharePath(token))}`
}
