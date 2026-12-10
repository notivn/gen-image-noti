import { describe, expect, it } from "vitest"

import {
  hashShareToken,
  isWellFormedShareToken,
  newShareToken,
  safeShareFileName,
  SHARE_TOKEN_BYTES,
  sharePath,
  shareUrl,
} from "./token"

describe("share token", () => {
  it("is 256 random bits, base64url without padding (43 chars)", () => {
    expect(SHARE_TOKEN_BYTES * 8).toBeGreaterThanOrEqual(128)
    const t = newShareToken()
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(Buffer.from(t, "base64url")).toHaveLength(32)
    expect(isWellFormedShareToken(t)).toBe(true)
  })

  it("never repeats (1000 draws)", () => {
    const seen = new Set(Array.from({ length: 1000 }, newShareToken))
    expect(seen.size).toBe(1000)
  })

  it("hashes to 64 lower-case hex chars, deterministic, different per token", () => {
    const a = newShareToken()
    const b = newShareToken()
    expect(hashShareToken(a)).toMatch(/^[0-9a-f]{64}$/)
    expect(hashShareToken(a)).toBe(hashShareToken(a))
    expect(hashShareToken(a)).not.toBe(hashShareToken(b))
  })

  it.each([
    ["", "empty"],
    ["abc", "short"],
    ["A".repeat(42), "42 chars"],
    ["A".repeat(44), "44 chars"],
    ["A".repeat(10_000), "huge"],
    [`${"A".repeat(42)}=`, "padding"],
    [`${"A".repeat(41)}..`, "dots"],
    ["../../../../etc/passwd/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "traversal"],
    [`${"A".repeat(42)}/`, "slash"],
    [`${"A".repeat(42)}+`, "base64 (not url) char"],
    [`${"A".repeat(42)}é`, "non-ascii"],
    [`${"A".repeat(42)}%`, "percent"],
  ])("rejects a malformed token (%#: %s)", (token) => {
    expect(isWellFormedShareToken(token)).toBe(false)
  })

  it("rejects non-strings", () => {
    for (const v of [null, undefined, 42, {}, ["x"]])
      expect(isWellFormedShareToken(v)).toBe(false)
  })

  it("builds the public path and URL", () => {
    const t = "A".repeat(43)
    expect(sharePath(t)).toBe(`/s/${t}`)
    expect(shareUrl("https://anh.example.vn/", t)).toBe(
      `https://anh.example.vn/s/${t}`
    )
  })

  it("serves only camera-style file names, anything else is generic", () => {
    expect(safeShareFileName("IMG_20261209_101112.jpg")).toBe(
      "IMG_20261209_101112.jpg"
    )
    expect(safeShareFileName("IMG_20261209_101112_2.jpg")).toBe(
      "IMG_20261209_101112_2.jpg"
    )
    for (const bad of [
      null,
      "",
      'a".jpg',
      "../x.jpg",
      "IMG_20261209_101112.jpg\r\nX-Evil: 1",
      "feedback my pham.jpg",
    ])
      expect(safeShareFileName(bad)).toBe("image.jpg")
  })
})
