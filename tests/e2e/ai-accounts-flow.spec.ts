// Tài khoản AI (GATEWAY_FAKE=1): "Thêm kết nối" -> Gemini -> the whole Cookie line (fake values) + risk box +
// password adds a Google account card; the 2 cookies alone are refused in the form (Google needs the whole line since
// about 2026-11-19); the card is then deleted with the password again. Runs at 1440 and 390. The fake gateway keeps
// its accounts in memory of the app process, so the test removes what it added.
import { expect, test } from "@playwright/test"

import { ADMIN } from "./support/env"

const FAKE_PAIR =
  "__Secure-1PSID=g.a000e2efakefakefakefakefake; __Secure-1PSIDTS=sidts-e2efakefakefakefakefake"
const FAKE_COOKIE = `SID=e2e; HSID=e2e; ${FAKE_PAIR}; OSID=e2e`

test("thêm và xoá kết nối Gemini bằng cookie", async ({ page }, info) => {
  const label = `Gemini e2e ${info.project.name} ${Date.now() % 100000}`
  await page.goto("/settings/ai-accounts")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Tài khoản AI"
  )

  await page.getByRole("button", { name: "Thêm kết nối" }).click()
  const chooser = page.getByRole("dialog", { name: "Thêm kết nối AI" })
  await expect(chooser.getByRole("button", { name: /ChatGPT/ })).toBeEnabled()
  await chooser.getByRole("button", { name: /Gemini/ }).click()

  const dialog = page.getByRole("dialog", { name: "Thêm tài khoản Gemini" })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel("Tên gọi").fill(label)
  const cookies = dialog.getByLabel("Dòng Cookie", { exact: true })
  await cookies.fill(FAKE_PAIR)
  await dialog.getByLabel("Tôi đã đọc và chấp nhận rủi ro").check()
  await dialog.getByLabel("Mật khẩu của bạn").fill(ADMIN.password)
  await dialog.getByRole("button", { name: "Thêm tài khoản" }).click()
  await expect(
    dialog.getByText(/Chỉ có __Secure-1PSID và __Secure-1PSIDTS/)
  ).toBeVisible()

  await cookies.fill(FAKE_COOKIE)
  await dialog.getByRole("button", { name: "Thêm tài khoản" }).click()
  await expect(dialog).toBeHidden({ timeout: 15_000 })

  const card = page
    .getByRole("list", { name: "Tài khoản Gemini" })
    .getByRole("listitem")
    .filter({ hasText: label })
    .first()
  await expect(card).toBeVisible()
  await expect(card.getByRole("button", { name: "Đổi cookie" })).toBeVisible()

  await card.getByRole("button", { name: "Thao tác khác" }).click()
  await page.getByRole("menuitem", { name: "Xoá khỏi gateway" }).click()
  const confirm = page.getByRole("dialog", { name: "Xoá tài khoản Gemini?" })
  await confirm.getByLabel("Mật khẩu của bạn").fill(ADMIN.password)
  await confirm.getByRole("button", { name: "Xoá khỏi gateway" }).click()
  await expect(confirm).toBeHidden({ timeout: 15_000 })
  await expect(page.getByText(label)).toHaveCount(0)
})
