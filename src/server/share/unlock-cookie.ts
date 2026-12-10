// "Password accepted" cookie of a share link in mode "password". Value: "<linkId>.<accessVersion>.<expMs>.<sig>",
// sig = HMAC-SHA256 over the first three parts with a key derived (HKDF) from BETTER_AUTH_SECRET, so it cannot be
// forged or moved to another link. It is only valid while the link keeps the same access_version (changing the
// password or the mode bumps it) and before its own expiry (<= 12 h, never later than the link's expiry). Revoking /
// deleting the link kills it too because the link itself is checked first on every request.
// Cookie attributes (set by the unlock action): HttpOnly, SameSite=Lax, Secure on https, Path=/s/<token>.
// Pure, framework-free.
import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto"

export const UNLOCK_COOKIE_NAME = "gi_share_unlock"
/** how long one password entry is remembered on a device */
export const UNLOCK_COOKIE_MAX_AGE_MS = 12 * 60 * 60_000
const MAX_VALUE_LENGTH = 200
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export interface UnlockClaims {
  linkId: string
  accessVersion: number
  /** epoch ms */
  exp: number
}

/** HMAC key of the unlock cookies, derived from the app secret (a separate key per purpose). */
export function unlockCookieKey(appSecret: string): Buffer {
  return Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(appSecret, "utf8"),
      Buffer.from("gen-image", "utf8"),
      Buffer.from("share-unlock-cookie/v1", "utf8"),
      32
    )
  )
}

function mac(key: Buffer, payload: string): Buffer {
  return createHmac("sha256", key)
    .update(`share-unlock.v1|${payload}`, "utf8")
    .digest()
}

/** Expiry of a new cookie: 12 h from now, never after the link itself expires. */
export function unlockCookieExpiry(
  now: number,
  linkExpiresAt: Date | null
): number {
  const max = now + UNLOCK_COOKIE_MAX_AGE_MS
  return linkExpiresAt ? Math.min(max, linkExpiresAt.getTime()) : max
}

export function signUnlockCookie(claims: UnlockClaims, key: Buffer): string {
  const payload = `${claims.linkId}.${claims.accessVersion}.${claims.exp}`
  return `${payload}.${mac(key, payload).toString("base64url")}`
}

/** true when `value` is a genuine, unexpired cookie for exactly this link + access version. */
export function verifyUnlockCookie(
  value: string | null | undefined,
  key: Buffer,
  expected: { linkId: string; accessVersion: number },
  now: number
): boolean {
  if (!value || value.length > MAX_VALUE_LENGTH) return false
  const parts = value.split(".")
  if (parts.length !== 4) return false
  const [linkId, version, exp, sig] = parts as [string, string, string, string]
  if (
    !UUID_RE.test(linkId) ||
    !/^\d{1,9}$/.test(version) ||
    !/^\d{1,15}$/.test(exp)
  )
    return false
  const given = Buffer.from(sig, "base64url")
  const want = mac(key, `${linkId}.${version}.${exp}`)
  if (given.length !== want.length || !timingSafeEqual(given, want))
    return false
  return (
    linkId === expected.linkId &&
    Number(version) === expected.accessVersion &&
    Number(exp) > now
  )
}
