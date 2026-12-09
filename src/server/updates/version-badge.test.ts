import { describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))

import { versionBadgeFrom } from "./version-badge"

describe("versionBadgeFrom", () => {
  it("hides release info from staff", () => {
    expect(versionBadgeFrom("0.1.0", "staff", "0.2.0")).toEqual({
      current: "0.1.0",
      latestVersion: null,
      latestKnown: null,
    })
  })

  it("flags a newer release for admins", () => {
    expect(versionBadgeFrom("0.1.0", "admin", "0.2.0")).toEqual({
      current: "0.1.0",
      latestVersion: "0.2.0",
      latestKnown: "0.2.0",
    })
  })

  it("keeps latestKnown but no update when already current", () => {
    expect(versionBadgeFrom("0.2.0", "admin", "0.2.0")).toEqual({
      current: "0.2.0",
      latestVersion: null,
      latestKnown: "0.2.0",
    })
  })
})
