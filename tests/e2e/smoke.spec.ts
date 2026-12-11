// Smoke at 1440 and 390 px (projects smoke-1440 / smoke-390): every main page renders its title, has no horizontal
// page scroll, no uncaught error and no console error; phones show the bottom navigation.
import { expect, test } from "@playwright/test"

const PAGES: { path: string; title: string | RegExp }[] = [
  { path: "/", title: /^Chào / },
  { path: "/studio", title: "Tạo ảnh" },
  { path: "/studio?mode=compose", title: "Tạo ảnh" },
  { path: "/library", title: "Thư viện" },
  { path: "/assets", title: "Kho" },
  { path: "/assets?tab=logos", title: "Kho" },
  { path: "/assets?tab=backgrounds", title: "Kho" },
  { path: "/guide", title: "Hướng dẫn sử dụng" },
  { path: "/settings/prompts", title: "Prompt mẫu" },
  { path: "/settings/ai-accounts", title: "Tài khoản AI" },
  { path: "/settings/image-processing", title: "Xử lý ảnh" },
  { path: "/settings/users", title: "Người dùng" },
  { path: "/settings/updates", title: "Cập nhật hệ thống" },
  { path: "/account", title: "Tài khoản" },
]

for (const p of PAGES) {
  test(`trang ${p.path} hiển thị gọn, không lỗi`, async ({ page }, info) => {
    const errors: string[] = []
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`))
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(`console: ${m.text()}`)
    })
    await page.goto(p.path)
    await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(
      p.title
    )
    await page.waitForLoadState("networkidle")
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    )
    expect(
      overflow,
      `tràn ngang ${overflow}px ở ${info.project.name}`
    ).toBeLessThanOrEqual(1)
    // exactly one brand (red gradient) button per page (AGENTS.md rule 2)
    await expect(page.locator('main [data-variant="brand"]')).toHaveCount(1)
    if (info.project.name === "smoke-390") {
      await expect(
        page.getByRole("navigation", { name: "Điều hướng nhanh" })
      ).toBeVisible()
    }
    expect(errors).toEqual([])
  })
}

test("lô ảnh không tồn tại hiện trang 404 trong khung ứng dụng", async ({
  page,
}) => {
  // inside the route's loading.tsx boundary the 404 UI streams (HTTP 200): assert the screen, not the status
  await page.goto("/library/00000000-0000-4000-8000-000000000000")
  await expect(
    page.getByRole("heading", { name: "Không tìm thấy trang" })
  ).toBeVisible()
  await expect(page.getByRole("link", { name: "Về Tổng quan" })).toBeVisible()
})

test("thanh trên điện thoại: logo và tên trang thẳng hàng giữa thanh", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "smoke-390", "logo chỉ hiện trên điện thoại")
  await page.goto("/")
  const centers = await page.evaluate(() => {
    const mid = (el: Element | null) => {
      const b = el!.getBoundingClientRect()
      return b.top + b.height / 2
    }
    const bar = document.querySelector('[data-slot="app-topbar"] > div')
    return {
      bar: mid(bar),
      logo: mid(bar!.querySelector('[data-slot="brand-logo"]')),
      title: mid(bar!.querySelector('[data-slot="breadcrumb-page"]')),
    }
  })
  expect(Math.abs(centers.logo - centers.bar)).toBeLessThanOrEqual(1)
  expect(Math.abs(centers.title - centers.bar)).toBeLessThanOrEqual(1)
})
