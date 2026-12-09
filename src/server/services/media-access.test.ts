import { describe, expect, it } from "vitest"

import { canViewAsset } from "./media-access"

const admin = { id: "a", role: "admin" as const }
const staff = { id: "s", role: "staff" as const }

describe("canViewAsset", () => {
  it("quản trị viên xem được mọi file", () => {
    expect(canViewAsset(admin, { kind: "output", ownerId: "x" }, false)).toBe(
      true
    )
  })

  it("nhân viên xem file của mình, file Kho dùng chung", () => {
    expect(canViewAsset(staff, { kind: "output", ownerId: "s" }, false)).toBe(
      true
    )
    expect(canViewAsset(staff, { kind: "logo", ownerId: "x" }, false)).toBe(
      true
    )
    expect(
      canViewAsset(staff, { kind: "character", ownerId: null }, false)
    ).toBe(true)
  })

  it("file của người khác: theo cài đặt team_can_view", () => {
    expect(canViewAsset(staff, { kind: "output", ownerId: "x" }, true)).toBe(
      true
    )
    expect(canViewAsset(staff, { kind: "output", ownerId: "x" }, false)).toBe(
      false
    )
    expect(canViewAsset(staff, { kind: "source", ownerId: null }, false)).toBe(
      false
    )
  })
})

describe("canViewAsset - internal files and hidden characters", () => {
  const admin = { id: "a", role: "admin" as const }
  const staff = { id: "s", role: "staff" as const }

  it("master và raw không bao giờ được tải, kể cả admin và chủ", () => {
    for (const kind of ["master", "raw"]) {
      expect(canViewAsset(admin, { kind, ownerId: "a" }, true)).toBe(false)
      expect(canViewAsset(staff, { kind, ownerId: "s" }, true)).toBe(false)
    }
  })

  it("ảnh nhân vật ẩn: chỉ chủ hoặc khi xem cả đội", () => {
    const hidden = { kind: "character", ownerId: "x" }
    expect(canViewAsset(staff, hidden, false, false)).toBe(false)
    expect(canViewAsset(staff, hidden, true, false)).toBe(true)
    expect(
      canViewAsset(staff, { kind: "character", ownerId: "s" }, false, false)
    ).toBe(true)
    expect(canViewAsset(staff, hidden, false, true)).toBe(true)
  })
})
