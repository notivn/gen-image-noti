import { describe, expect, it } from "vitest"

import {
  signUnlockCookie,
  UNLOCK_COOKIE_MAX_AGE_MS,
  unlockCookieExpiry,
  unlockCookieKey,
  verifyUnlockCookie,
} from "./unlock-cookie"

const KEY = unlockCookieKey("test-secret-test-secret-test-secret-0000")
const LINK = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const OTHER = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c"
const NOW = 1_800_000_000_000

function cookie(
  over: Partial<{ linkId: string; v: number; exp: number }> = {}
) {
  return signUnlockCookie(
    {
      linkId: over.linkId ?? LINK,
      accessVersion: over.v ?? 3,
      exp: over.exp ?? NOW + 60_000,
    },
    KEY
  )
}

const expected = { linkId: LINK, accessVersion: 3 }

describe("share unlock cookie", () => {
  it("accepts a genuine cookie for the same link + access version", () => {
    expect(verifyUnlockCookie(cookie(), KEY, expected, NOW)).toBe(true)
  })

  it("refuses another link, another access version (password / mode changed), an expired cookie", () => {
    expect(
      verifyUnlockCookie(cookie({ linkId: OTHER }), KEY, expected, NOW)
    ).toBe(false)
    expect(verifyUnlockCookie(cookie({ v: 2 }), KEY, expected, NOW)).toBe(false)
    expect(verifyUnlockCookie(cookie({ v: 4 }), KEY, expected, NOW)).toBe(false)
    expect(verifyUnlockCookie(cookie({ exp: NOW }), KEY, expected, NOW)).toBe(
      false
    )
    expect(
      verifyUnlockCookie(cookie({ exp: NOW - 1 }), KEY, expected, NOW)
    ).toBe(false)
  })

  it("refuses a cookie signed with another secret", () => {
    const other = unlockCookieKey("another-secret-another-secret-00000000")
    expect(verifyUnlockCookie(cookie(), other, expected, NOW)).toBe(false)
  })

  it("refuses any tampering of any part", () => {
    const good = cookie()
    const [id, v, exp, sig] = good.split(".") as [
      string,
      string,
      string,
      string,
    ]
    const tampered = [
      `${id}.${v}.${Number(exp) + 3_600_000}.${sig}`, // extend the expiry
      `${id}.4.${exp}.${sig}`, // claim the new access version
      `${OTHER}.${v}.${exp}.${sig}`, // move to another link
      `${id}.${v}.${exp}.${sig.slice(0, -2)}AA`, // forge the MAC
      `${id}.${v}.${exp}.`, // drop the MAC
      `${id}.${v}.${exp}`, // 3 parts
      `${good}.x`, // 5 parts
      `${id}.${v}.${exp}.${sig}${"A".repeat(200)}`, // too long
      `${id.toUpperCase()}.${v}.${exp}.${sig}`, // not the canonical uuid
      `${id}.-1.${exp}.${sig}`,
      `${id}.${v}.1e20.${sig}`,
      "",
    ]
    for (const value of tampered)
      expect(verifyUnlockCookie(value, KEY, expected, NOW)).toBe(false)
    expect(verifyUnlockCookie(null, KEY, expected, NOW)).toBe(false)
    expect(verifyUnlockCookie(undefined, KEY, expected, NOW)).toBe(false)
  })

  it("lives at most 12 h and never beyond the link's own expiry", () => {
    expect(unlockCookieExpiry(NOW, null)).toBe(NOW + UNLOCK_COOKIE_MAX_AGE_MS)
    expect(unlockCookieExpiry(NOW, new Date(NOW + 5 * 60_000))).toBe(
      NOW + 5 * 60_000
    )
    expect(unlockCookieExpiry(NOW, new Date(NOW + 48 * 3_600_000))).toBe(
      NOW + UNLOCK_COOKIE_MAX_AGE_MS
    )
  })

  it("derives a stable 32-byte key per secret", () => {
    expect(KEY).toHaveLength(32)
    expect(unlockCookieKey("test-secret-test-secret-test-secret-0000")).toEqual(
      KEY
    )
  })
})
