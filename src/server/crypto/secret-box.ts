// Small authenticated-encryption box for the few secrets the app itself keeps (today: share-link tokens, so the owner
// can copy a link again later). AES-256-GCM with a random 96-bit IV, keys from ENCRYPTION_KEYS
// ("1:<base64 32 bytes>[,2:<base64 32 bytes>]"): the FIRST key encrypts, every listed key decrypts (rotation = put the
// new key first, keep the old one until nothing uses it). `aad` binds a ciphertext to its row (e.g. the token hash), so
// a value copied onto another row does not decrypt. Missing / malformed keys = boxing is unavailable (null), never a
// crash. Framework-free (worker-shared): no next/*.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"

const VERSION = "v1"
const IV_BYTES = 12
const KEY_BYTES = 32
const KEY_ID_RE = /^[A-Za-z0-9]{1,8}$/

export interface BoxKey {
  id: string
  key: Buffer
}

/** Parse ENCRYPTION_KEYS; malformed entries are skipped (an empty list = no encryption available). */
export function parseEncryptionKeys(raw: string | null | undefined): BoxKey[] {
  const out: BoxKey[] = []
  const seen = new Set<string>()
  for (const part of (raw ?? "").split(",")) {
    const entry = part.trim()
    const colon = entry.indexOf(":")
    if (colon <= 0) continue
    const id = entry.slice(0, colon).trim()
    const b64 = entry.slice(colon + 1).trim()
    if (!KEY_ID_RE.test(id) || seen.has(id)) continue
    const key = Buffer.from(b64, "base64")
    if (key.length !== KEY_BYTES) continue
    seen.add(id)
    out.push({ id, key })
  }
  return out
}

function keysFromEnv(): BoxKey[] {
  return parseEncryptionKeys(process.env.ENCRYPTION_KEYS)
}

/** true when ENCRYPTION_KEYS holds at least one valid key */
export function canSeal(keys: BoxKey[] = keysFromEnv()): boolean {
  return keys.length > 0
}

/** "v1.<keyId>.<iv>.<ciphertext>.<tag>" (base64url parts), or null when no key is configured. */
export function seal(
  plaintext: string,
  aad: string,
  keys: BoxKey[] = keysFromEnv()
): string | null {
  const current = keys[0]
  if (!current) return null
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv("aes-256-gcm", current.key, iv)
  cipher.setAAD(Buffer.from(aad, "utf8"))
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()])
  const tag = cipher.getAuthTag()
  return [
    VERSION,
    current.id,
    iv.toString("base64url"),
    ct.toString("base64url"),
    tag.toString("base64url"),
  ].join(".")
}

/** The plaintext, or null (unknown key id, tampered value, wrong aad, malformed). Never throws. */
export function open(
  boxed: string | null | undefined,
  aad: string,
  keys: BoxKey[] = keysFromEnv()
): string | null {
  if (!boxed) return null
  const parts = boxed.split(".")
  if (parts.length !== 5 || parts[0] !== VERSION) return null
  const [, id, ivB64, ctB64, tagB64] = parts as [
    string,
    string,
    string,
    string,
    string,
  ]
  const k = keys.find((x) => x.id === id)
  if (!k) return null
  try {
    const iv = Buffer.from(ivB64, "base64url")
    const tag = Buffer.from(tagB64, "base64url")
    if (iv.length !== IV_BYTES || tag.length !== 16) return null
    const decipher = createDecipheriv("aes-256-gcm", k.key, iv)
    decipher.setAAD(Buffer.from(aad, "utf8"))
    decipher.setAuthTag(tag)
    return Buffer.concat([
      decipher.update(Buffer.from(ctB64, "base64url")),
      decipher.final(),
    ]).toString("utf8")
  } catch {
    return null
  }
}
