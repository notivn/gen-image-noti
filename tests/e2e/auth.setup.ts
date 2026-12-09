// First run: /setup refuses a wrong SETUP_TOKEN, creates the first admin with the right one and lands on Tổng quan
// (2FA optional by default); /setup then closes itself. A clean sign-in (wrong password first) saves the storage
// state used by the smoke projects.
import { mkdirSync } from "node:fs"
import path from "node:path"
import { expect, test as setup } from "@playwright/test"

import { ADMIN, ADMIN_STATE, setupToken } from "./support/env"

setup.describe.configure({ mode: "serial" })

setup("tạo quản trị viên đầu tiên ở /setup", async ({ page }) => {
  await page.goto("/setup")
  await expect(page.getByText("Thiết lập Gen Image")).toBeVisible()

  await page.getByLabel("Họ tên").fill(ADMIN.name)
  await page.getByLabel("Email").fill(ADMIN.email)
  await page.getByLabel("Mật khẩu", { exact: true }).fill(ADMIN.password)
  await page.getByLabel("Nhập lại mật khẩu").fill(ADMIN.password)
  await page
    .getByLabel("Mã thiết lập (SETUP_TOKEN)")
    .fill("sai-ma-thiet-lap-000000000000")
  await page.getByRole("button", { name: "Tạo quản trị viên" }).click()
  await expect(
    page.getByRole("alert").filter({ hasText: "Mã thiết lập không đúng." })
  ).toBeVisible()

  await page.getByLabel("Mã thiết lập (SETUP_TOKEN)").fill(setupToken())
  await page.getByRole("button", { name: "Tạo quản trị viên" }).click()
  await page.waitForURL((u) => u.pathname === "/")
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    ADMIN.name
  )

  // /setup closes itself once a user exists
  const res = await page.request.get("/setup")
  expect(res.status()).toBe(404)
})

setup(
  "đăng nhập lại bằng email + mật khẩu và lưu phiên",
  async ({ browser }) => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.goto("/login")
    await page.getByLabel("Email").fill(ADMIN.email)
    await page
      .getByLabel("Mật khẩu", { exact: true })
      .fill(`${ADMIN.password}x`)
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click()
    await expect(
      page.getByText("Email hoặc mật khẩu không đúng.")
    ).toBeVisible()

    await page.getByLabel("Mật khẩu", { exact: true }).fill(ADMIN.password)
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click()
    await page.waitForURL((u) => u.pathname === "/")
    mkdirSync(path.dirname(ADMIN_STATE), { recursive: true })
    await context.storageState({ path: ADMIN_STATE })
    await context.close()
  }
)
