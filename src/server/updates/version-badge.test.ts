import { describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}))

import { versionBadgeFrom } from "./version-badge"

describe("versionBadgeFrom", () => {
  it("hides release info from staff", () => {
    expect(versionBadgeFrom("0.1.0", "staff", "0.2.0")).toEqual({
      current: "0.1.0",
      latestVersion: null,
      latestKnown: null,
    })
  })

  it("flags a newer release for admins with a notes preview", () => {
    expect(
      versionBadgeFrom("0.1.0", "admin", "0.2.0", {
        notes:
          "Gen Image by noti.vn - phiên bản 0.2.0\n\nTóm tắt\nTÍNH NĂNG\n- a",
      })
    ).toEqual({
      current: "0.1.0",
      latestVersion: "0.2.0",
      latestKnown: "0.2.0",
      notesPreview: ["Gen Image by noti.vn - phiên bản 0.2.0", "Tóm tắt", "a"],
      bannerDismissed: false,
    })
  })

  it("remembers the banner dismissal for that version only", () => {
    expect(
      versionBadgeFrom("0.1.0", "admin", "0.2.0", { dismissedVersion: "0.2.0" })
        .bannerDismissed
    ).toBe(true)
    expect(
      versionBadgeFrom("0.1.0", "admin", "0.3.0", { dismissedVersion: "0.2.0" })
        .bannerDismissed
    ).toBe(false)
  })

  it("keeps latestKnown but no update when already current", () => {
    expect(versionBadgeFrom("0.2.0", "admin", "0.2.0")).toEqual({
      current: "0.2.0",
      latestVersion: null,
      latestKnown: "0.2.0",
    })
  })

  it("never offers an update to a dev build", () => {
    expect(versionBadgeFrom("dev", "admin", "0.2.0").latestVersion).toBeNull()
  })
})
