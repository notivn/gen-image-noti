// 2FA policy: optional by default, forced only by stored settings. Ported from Ads-Agent-Simple (v0.19.0).
import { describe, expect, it } from "vitest"

import {
  ENABLE_2FA_PATH,
  firstAdminLandingPath,
  HOME_PATH,
  twoFactorRequiredFor,
  type TwoFactorPolicy,
} from "./two-factor-policy"

const OFF: TwoFactorPolicy = { admin: false, all: false }
const ADMIN_ONLY: TwoFactorPolicy = { admin: true, all: false }
const ALL: TwoFactorPolicy = { admin: false, all: true }

describe("chính sách 2FA", () => {
  it("mặc định (2 công tắc tắt): không ép ai bật 2FA, kể cả quản trị viên", () => {
    expect(twoFactorRequiredFor("admin", OFF)).toBe(false)
    expect(twoFactorRequiredFor("staff", OFF)).toBe(false)
  })

  it("bật bắt buộc cho quản trị viên: chỉ ép quản trị viên", () => {
    expect(twoFactorRequiredFor("admin", ADMIN_ONLY)).toBe(true)
    expect(twoFactorRequiredFor("staff", ADMIN_ONLY)).toBe(false)
  })

  it("bật bắt buộc cho mọi người: ép cả quản trị viên lẫn nhân viên", () => {
    expect(twoFactorRequiredFor("admin", ALL)).toBe(true)
    expect(twoFactorRequiredFor("staff", ALL)).toBe(true)
    expect(twoFactorRequiredFor(null, ALL)).toBe(true)
  })

  it("vai trò lạ / thiếu không được coi là quản trị viên", () => {
    expect(twoFactorRequiredFor("Admin", ADMIN_ONLY)).toBe(false)
    expect(twoFactorRequiredFor(undefined, ADMIN_ONLY)).toBe(false)
  })
})

describe("/setup: quản trị viên đầu tiên đi đâu sau khi tạo", () => {
  it("2FA tuỳ chọn: vào thẳng Tổng quan, không qua trang bật 2FA", () => {
    expect(firstAdminLandingPath(OFF)).toBe(HOME_PATH)
    expect(firstAdminLandingPath(OFF)).toBe("/")
  })

  it("chính sách đang bắt buộc (hoặc đọc cài đặt lỗi, fail-closed): bật 2FA trước", () => {
    for (const p of [ADMIN_ONLY, ALL, { admin: true, all: true }])
      expect(firstAdminLandingPath(p)).toBe(ENABLE_2FA_PATH)
    expect(ENABLE_2FA_PATH).toBe("/security/enable-2fa")
  })
})
