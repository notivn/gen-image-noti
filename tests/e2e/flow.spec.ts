// Main flow at 1440 and 390 px with the fake gateway (GATEWAY_FAKE=1, real worker + image pipeline):
// Studio upload -> create a batch of 2 -> live progress on the batch page -> images done -> lightbox -> zip download ->
// bulk delete of that batch on /library (select, type DELETE).
import sharp from "sharp"
import { expect, test } from "@playwright/test"

import { openPicker } from "./support/studio"

async function productPhoto(): Promise<Buffer> {
  // a plain "product" photo: coloured box on a light background (no AI involved)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200">
    <rect width="900" height="1200" fill="#f3efe8"/>
    <rect x="300" y="380" width="300" height="460" rx="40" fill="#d9480f"/>
    <rect x="360" y="300" width="180" height="100" rx="20" fill="#343a40"/>
  </svg>`
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer()
}

test("tạo lô 2 ảnh từ Studio, xem tiến độ, phóng to và tải zip", async ({
  page,
}) => {
  test.setTimeout(150_000)
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`))

  await page.goto("/studio")
  await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(
    "Tạo ảnh"
  )
  await page.setInputFiles("#studio-feedback-photo", {
    name: "san-pham.jpg",
    mimeType: "image/jpeg",
    buffer: await productPhoto(),
  })
  // upload finished: the brush tool for the product area is offered
  await expect(page.getByRole("button", { name: "Tô đồ vật" })).toBeVisible({
    timeout: 30_000,
  })
  const templates = await openPicker(page, "Prompt mẫu")
  await templates.getByRole("radio").first().click()
  await expect(templates).toBeHidden()
  await page.fill("#studio-count", "2")
  await page.getByRole("button", { name: /^Tạo 2 ảnh$/ }).click()

  await page.waitForURL(/\/library\/[0-9a-f-]{36}$/, { timeout: 60_000 })
  // the worker (fake gateway: 0.4 - 1.5 s per image + post-processing) finishes both; the page polls every 2 s
  for (const n of [1, 2])
    await expect(
      page.getByRole("button", { name: `Phóng to ảnh ${n}` })
    ).toBeVisible({ timeout: 90_000 })

  await page.getByRole("button", { name: "Phóng to ảnh 1" }).click()
  const lightbox = page.locator(".yarl__container")
  await expect(lightbox).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(lightbox).toBeHidden()

  const download = page.waitForEvent("download")
  await page
    .getByRole("button", { name: /Tải tất cả/ })
    .or(page.getByRole("link", { name: /Tải tất cả/ }))
    .first()
    .click()
  expect((await download).suggestedFilename()).toMatch(/\.zip$/)

  // bulk delete on /library: "Chọn lô" -> tap the batch -> Xoá -> type DELETE
  const batchId = page.url().split("/").pop()!
  await page.goto("/library")
  await page.getByRole("button", { name: "Chọn lô", exact: true }).click()
  const toggle = page.locator(
    `[data-batch-id="${batchId}"] button[aria-pressed]`
  )
  await toggle.click()
  const bar = page.getByRole("toolbar", { name: "Thanh thao tác lô đã chọn" })
  await expect(bar).toContainText("Đã chọn 1 lô")
  await bar.getByRole("button", { name: "Xoá" }).click()
  const dialog = page.getByRole("alertdialog")
  const confirm = dialog.getByRole("button", { name: "Xoá 1 lô" })
  await expect(confirm).toBeDisabled()
  await dialog.getByRole("textbox").fill("DELETE")
  await confirm.click()
  await expect(page.getByText("Đã xoá lô ảnh.")).toBeVisible()
  await expect(
    page.locator(`[data-batch-id="${batchId}"]`).filter({ visible: true })
  ).toHaveCount(0)

  expect(errors).toEqual([])
})
