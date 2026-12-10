// Share-link tokens (.agents/references/share-links.md): 32 random bytes (256 bits) from the CSPRNG, base64url
// (43 chars, no padding). Only the SHA-256 is used for lookup; a malformed token never reaches the database.
// Pure, framework-free.
import { createHash, randomBytes } from "node:crypto"

export const SHARE_TOKEN_BYTES = 32
/** exactly the shape newShareToken() produces: anything else (traversal, huge strings, padding) is rejected */
export const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/

export function newShareToken(): string {
  return randomBytes(SHARE_TOKEN_BYTES).toString("base64url")
}

export function isWellFormedShareToken(token: unknown): token is string {
  return typeof token === "string" && SHARE_TOKEN_RE.test(token)
}

/** hex SHA-256 of the token (share_links.token_hash). A 256-bit random token needs no salt or slow hash. */
export function hashShareToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex")
}

/** Path of the public page of a token. */
export function sharePath(token: string): string {
  return `/s/${token}`
}

/** Absolute link for the owner to copy (base = public app URL without trailing slash). */
export function shareUrl(base: string, token: string): string {
  return `${base.replace(/\/+$/, "")}${sharePath(token)}`
}

/** camera-style names the pipeline writes (IMG_YYYYMMDD_HHMMSS[_n].jpg) */
const CAMERA_NAME_RE = /^IMG_\d{8}_\d{6}(?:_\d{1,3})?\.jpg$/

/** File name of the shared JPG: the camera-style name when it is one, else a generic one (never user text). */
export function safeShareFileName(downloadName: string | null): string {
  return downloadName && CAMERA_NAME_RE.test(downloadName)
    ? downloadName
    : "image.jpg"
}
