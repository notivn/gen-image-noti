// Exhaustive check of the share-link access rule: every combination of mode x link state x viewer.
import { describe, expect, it } from "vitest"

import { SHARE_LINK_MODES, type ShareLinkMode } from "@/server/db/enums"

import {
  decideShareAccess,
  isShareLinkLive,
  shareLinkStatus,
  type ShareAccess,
  type ShareLinkState,
} from "./access"

const NOW = new Date("2026-12-10T10:00:00Z")
const PAST = new Date(NOW.getTime() - 1)
const FUTURE = new Date(NOW.getTime() + 60_000)
const EXPIRIES = [null, PAST, NOW, FUTURE] as const
const BOOLS = [true, false] as const

/** The rule written independently of the implementation. */
function expected(
  s: ShareLinkState,
  viewer: { signedIn: boolean; unlocked: boolean }
): ShareAccess {
  const expired = s.expiresAt !== null && s.expiresAt <= NOW
  const dead =
    !!s.revokedAt ||
    expired ||
    s.batchDeleted ||
    !s.itemDone ||
    !s.outputAvailable ||
    !s.creatorActive
  if (dead) return "gone"
  if (s.mode === "public") return "ok"
  if (s.mode === "account") return viewer.signedIn ? "ok" : "login"
  return viewer.unlocked ? "ok" : "password"
}

function* states(): Generator<ShareLinkState> {
  for (const mode of SHARE_LINK_MODES)
    for (const revokedAt of [null, PAST])
      for (const expiresAt of EXPIRIES)
        for (const batchDeleted of BOOLS)
          for (const itemDone of BOOLS)
            for (const outputAvailable of BOOLS)
              for (const creatorActive of BOOLS)
                yield {
                  mode,
                  revokedAt,
                  expiresAt,
                  batchDeleted,
                  itemDone,
                  outputAvailable,
                  creatorActive,
                }
}

const live = (mode: ShareLinkMode): ShareLinkState => ({
  mode,
  revokedAt: null,
  expiresAt: null,
  batchDeleted: false,
  itemDone: true,
  outputAvailable: true,
  creatorActive: true,
})

describe("decideShareAccess", () => {
  it("matches the written rule for every mode x state x viewer (384 states x 4 viewers)", () => {
    let n = 0
    for (const s of states())
      for (const signedIn of BOOLS)
        for (const unlocked of BOOLS) {
          const viewer = { signedIn, unlocked }
          expect(
            decideShareAccess(s, viewer, NOW),
            JSON.stringify({ s, viewer })
          ).toBe(expected(s, viewer))
          n++
        }
    expect(n).toBe(3 * 2 * 4 * 2 * 2 * 2 * 2 * 4)
  })

  it("an unknown link is gone whoever asks", () => {
    for (const signedIn of BOOLS)
      for (const unlocked of BOOLS)
        expect(decideShareAccess(null, { signedIn, unlocked }, NOW)).toBe(
          "gone"
        )
  })

  it("a dead link never reveals its mode (no login / password prompt)", () => {
    for (const s of states()) {
      if (isShareLinkLive(s, NOW)) continue
      expect(
        decideShareAccess(s, { signedIn: false, unlocked: false }, NOW)
      ).toBe("gone")
    }
  })

  it("expiry is exclusive: the link dies AT expires_at", () => {
    const s = { ...live("public"), expiresAt: NOW }
    expect(decideShareAccess(s, { signedIn: true, unlocked: true }, NOW)).toBe(
      "gone"
    )
    const before = new Date(NOW.getTime() - 1)
    expect(
      decideShareAccess(s, { signedIn: false, unlocked: false }, before)
    ).toBe("ok")
  })

  it("a session does not open a password link; an unlock cookie does not open an account link", () => {
    expect(
      decideShareAccess(
        live("password"),
        { signedIn: true, unlocked: false },
        NOW
      )
    ).toBe("password")
    expect(
      decideShareAccess(
        live("account"),
        { signedIn: false, unlocked: true },
        NOW
      )
    ).toBe("login")
  })

  it("fails closed on an unknown mode (corrupted row)", () => {
    const s = { ...live("public"), mode: "everyone" as ShareLinkMode }
    expect(decideShareAccess(s, { signedIn: true, unlocked: true }, NOW)).toBe(
      "gone"
    )
  })
})

describe("shareLinkStatus", () => {
  it("revoked > expired > unavailable > active", () => {
    const base = live("public")
    expect(shareLinkStatus(base, NOW)).toBe("active")
    expect(shareLinkStatus({ ...base, expiresAt: FUTURE }, NOW)).toBe("active")
    expect(shareLinkStatus({ ...base, batchDeleted: true }, NOW)).toBe(
      "unavailable"
    )
    expect(shareLinkStatus({ ...base, outputAvailable: false }, NOW)).toBe(
      "unavailable"
    )
    expect(
      shareLinkStatus({ ...base, expiresAt: PAST, batchDeleted: true }, NOW)
    ).toBe("expired")
    expect(
      shareLinkStatus({ ...base, revokedAt: PAST, expiresAt: PAST }, NOW)
    ).toBe("revoked")
  })
})
