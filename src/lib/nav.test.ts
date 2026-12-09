import { describe, expect, it } from "vitest"

import {
  BOTTOM_NAV_ITEMS,
  bottomMenuItemsForRole,
  buildBreadcrumbs,
  isBottomMenuActive,
  isNavActive,
  navItemsForRole,
} from "./nav"

describe("nav (product.md §3)", () => {
  it("nhân viên thấy 4 mục chính, không thấy mục Quản trị", () => {
    const staff = navItemsForRole("staff")
    expect(staff.main.map((i) => i.href)).toEqual([
      "/",
      "/studio",
      "/library",
      "/assets",
    ])
    expect(staff.admin).toEqual([])
    const menu = bottomMenuItemsForRole("staff")
    expect(menu.admin).toEqual([])
    expect(menu.main).toEqual([])
    expect(menu.account.href).toBe("/account")
  })

  it("quản trị viên thấy thêm nhóm Quản trị theo đúng thứ tự", () => {
    const admin = navItemsForRole("admin")
    expect(admin.admin.map((i) => i.href)).toEqual([
      "/settings/ai-accounts",
      "/settings/image-processing",
      "/settings/users",
      "/settings/updates",
    ])
    expect(bottomMenuItemsForRole("admin").admin).toHaveLength(4)
  })

  it("thanh đáy điện thoại: Tổng quan, Tạo ảnh, Thư viện, Kho (+ Menu do shell vẽ)", () => {
    expect(BOTTOM_NAV_ITEMS.map((i) => i.label)).toEqual([
      "Tổng quan",
      "Tạo ảnh",
      "Thư viện",
      "Kho",
    ])
  })

  it("isNavActive: '/' chỉ khớp đúng trang chủ, mục khác khớp cả trang con", () => {
    expect(isNavActive("/", "/")).toBe(true)
    expect(isNavActive("/library", "/")).toBe(false)
    expect(isNavActive("/library/abc", "/library")).toBe(true)
    expect(isNavActive("/library/", "/library")).toBe(true)
    expect(isNavActive("/libraryx", "/library")).toBe(false)
    expect(isNavActive("/settings/users", "/settings/users")).toBe(true)
  })

  it("tab Menu sáng khi đang ở trang quản trị hoặc tài khoản", () => {
    expect(isBottomMenuActive("/settings/updates")).toBe(true)
    expect(isBottomMenuActive("/account")).toBe(true)
    expect(isBottomMenuActive("/studio")).toBe(false)
  })

  it("breadcrumb", () => {
    expect(buildBreadcrumbs("/")).toEqual([{ label: "Tổng quan" }])
    expect(buildBreadcrumbs("/settings/users")).toEqual([
      { label: "Quản trị", href: "/settings/ai-accounts" },
      { label: "Người dùng" },
    ])
    expect(buildBreadcrumbs("/library/0190")).toEqual([
      { label: "Thư viện", href: "/library" },
      { label: "Lô ảnh" },
    ])
    expect(
      buildBreadcrumbs("/library/0190", { "/library/0190": "Lô 12/05" })
    ).toEqual([{ label: "Thư viện", href: "/library" }, { label: "Lô 12/05" }])
  })
})
