// Passwords of share links in mode "password": scrypt (memory-hard KDF from node:crypto, same family as the Better Auth
// user passwords) with a random 16-byte salt per link, compared in constant time. Stored as
// "scrypt$<N>$<r>$<p>$<salt b64url>$<hash b64url>". The plaintext is never logged, stored or returned.
// scrypt runs on the libuv thread pool (async): a burst of attempts does not block the event loop, and the caller
// rate-limits BEFORE hashing (src/server/services/share-links.ts) so the KDF cannot be used to burn CPU.
// Pure, framework-free.
import {
  randomBytes,
  scrypt,
  timingSafeEqual,
  type ScryptOptions,
} from "node:crypto"

const N = 16384
const R = 16
const P = 1
const KEY_LEN = 64
const SALT_BYTES = 16
/** 128 * N * r = 32 MiB: above node's default maxmem (32 MiB exactly is refused) */
const MAX_MEM = 64 * 1024 * 1024

function scryptAsync(
  password: string,
  salt: Buffer,
  keyLen: number,
  opts: ScryptOptions
): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, keyLen, opts, (err, key) =>
      err ? reject(err) : resolve(key)
    )
  )
}

/** NFC: the same Vietnamese text typed on iOS / Android / Windows hashes the same. */
function normalize(password: string): string {
  return password.normalize("NFC")
}

export async function hashSharePassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES)
  const key = await scryptAsync(normalize(password), salt, KEY_LEN, {
    N,
    r: R,
    p: P,
    maxmem: MAX_MEM,
  })
  return [
    "scrypt",
    N,
    R,
    P,
    salt.toString("base64url"),
    key.toString("base64url"),
  ].join("$")
}

/**
 * true when `password` matches `stored`. A malformed stored value, or parameters outside the ones this module writes
 * (a tampered row must not make the server allocate gigabytes), is a mismatch.
 */
export async function verifySharePassword(
  password: string,
  stored: string | null | undefined
): Promise<boolean> {
  if (!stored || typeof password !== "string") return false
  const parts = stored.split("$")
  if (parts.length !== 6 || parts[0] !== "scrypt") return false
  const n = Number(parts[1])
  const r = Number(parts[2])
  const p = Number(parts[3])
  if (n !== N || r !== R || p !== P) return false
  const salt = Buffer.from(parts[4]!, "base64url")
  const expected = Buffer.from(parts[5]!, "base64url")
  if (salt.length !== SALT_BYTES || expected.length !== KEY_LEN) return false
  let actual: Buffer
  try {
    actual = await scryptAsync(normalize(password), salt, KEY_LEN, {
      N: n,
      r,
      p,
      maxmem: MAX_MEM,
    })
  } catch {
    return false
  }
  return timingSafeEqual(actual, expected)
}
