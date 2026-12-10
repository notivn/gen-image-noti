import { randomBytes } from "node:crypto"
import { describe, expect, it } from "vitest"

import { canSeal, open, parseEncryptionKeys, seal } from "./secret-box"

const k1 = randomBytes(32).toString("base64")
const k2 = randomBytes(32).toString("base64")

describe("secret-box (AES-256-GCM, ENCRYPTION_KEYS)", () => {
  it("round-trips with the first key and never contains the plaintext", () => {
    const keys = parseEncryptionKeys(`1:${k1}`)
    const boxed = seal("bí-mật-token", "aad-1", keys)!
    expect(boxed).toMatch(
      /^v1\.1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
    )
    expect(boxed).not.toContain("token")
    expect(open(boxed, "aad-1", keys)).toBe("bí-mật-token")
    // random IV: two boxes of the same value differ
    expect(seal("bí-mật-token", "aad-1", keys)).not.toBe(boxed)
  })

  it("refuses another aad (a value moved to another row), tampering, unknown keys", () => {
    const keys = parseEncryptionKeys(`1:${k1}`)
    const boxed = seal("abc", "row-1", keys)!
    expect(open(boxed, "row-2", keys)).toBeNull()
    const parts = boxed.split(".")
    const flip = (s: string) => (s[0] === "A" ? "B" : "A") + s.slice(1)
    for (const i of [2, 3, 4]) {
      const bad = [...parts]
      bad[i] = flip(bad[i]!)
      expect(open(bad.join("."), "row-1", keys)).toBeNull()
    }
    expect(open(boxed, "row-1", parseEncryptionKeys(`2:${k2}`))).toBeNull()
    expect(open("v2.1.a.b.c", "row-1", keys)).toBeNull()
    expect(open("garbage", "row-1", keys)).toBeNull()
    expect(open(null, "row-1", keys)).toBeNull()
  })

  it("rotates: the new key (first) encrypts, the old one still decrypts", () => {
    const old = parseEncryptionKeys(`1:${k1}`)
    const boxedOld = seal("x", "a", old)!
    const rotated = parseEncryptionKeys(`2:${k2},1:${k1}`)
    expect(open(boxedOld, "a", rotated)).toBe("x")
    expect(seal("y", "a", rotated)!.startsWith("v1.2.")).toBe(true)
  })

  it("without a valid key boxing is unavailable (null), never a crash", () => {
    for (const raw of [
      undefined,
      "",
      "1:short",
      "nocolon",
      ":abc",
      `1:${k1.slice(4)}`,
    ]) {
      const keys = parseEncryptionKeys(raw)
      expect(keys).toEqual([])
      expect(canSeal(keys)).toBe(false)
      expect(seal("x", "a", keys)).toBeNull()
    }
    // duplicates: the first entry of an id wins
    expect(parseEncryptionKeys(`1:${k1},1:${k2}`)).toHaveLength(1)
  })
})
