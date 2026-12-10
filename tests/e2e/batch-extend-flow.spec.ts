// "Tạo thêm ảnh" at 1440 and 390 px (GATEWAY_FAKE=1, real worker): Studio batch of 1 -> done -> the brand button
// "Tạo thêm ảnh" opens the dialog -> 2 more images with an edited note -> the batch holds 3 images and the details
// list the edited prompt ("Ảnh 2-3"). E2E_SHOT_DIR=<dir> also saves screenshots of the dialog.
import path from "node:path"
import sharp from "sharp"
import { expect, test } from "@playwright/test"

import { openPicker } from "./support/studio"

async function productPhoto(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200">
    <rect width="900" height="1200" fill="#eef2f6"/>
    <rect x="320" y="360" width="260" height="480" rx="60" fill="#1c7ed6"/>
  </svg>`
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer()
}

test("tạo thêm ảnh vào lô đã xong, sửa ghi chú", async ({ page }, info) => {
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`))
  const shot = async (name: string) => {
    const dir = process.env.E2E_SHOT_DIR
    if (dir)
      await page.screenshot({
        path: path.join(dir, `extend-${name}-${info.project.name}.png`),
      })
  }

  await page.goto("/studio")
  await page.setInputFiles("#studio-feedback-photo", {
    name: "san-pham.jpg",
    mimeType: "image/jpeg",
    buffer: await productPhoto(),
  })
  await expect(page.getByRole("button", { name: "Tô đồ vật" })).toBeVisible({
    timeout: 30_000,
  })
  const templates = await openPicker(page, "Prompt mẫu")
  await templates.getByRole("radio").first().click()
  await expect(templates).toBeHidden()
  await page.fill("#studio-count", "1")
  await page.getByRole("button", { name: /^Tạo 1 ảnh$/ }).click()
  await page.waitForURL(/\/library\/[0-9a-f-]{36}$/, { timeout: 60_000 })
  await expect(
    page.getByRole("button", { name: "Phóng to ảnh 1" })
  ).toBeVisible({ timeout: 90_000 })

  // finished batch: "Tạo thêm ảnh" is the brand button
  const extend = page.getByRole("button", { name: "Tạo thêm ảnh" })
  await expect(extend).toBeVisible({ timeout: 15_000 })
  await extend.click()
  const dialog = page.getByRole("dialog", { name: "Tạo thêm ảnh vào lô" })
  await expect(dialog).toBeVisible()
  await dialog.getByRole("spinbutton").fill("2")
  await dialog.getByLabel("Ghi chú thêm").fill("nam 40 tuổi, ngoài trời")
  await expect(dialog.getByText(/Ảnh mới dùng nội dung đã sửa/)).toBeVisible()
  await shot("dialog")
  await dialog.getByRole("button", { name: "Tạo thêm 2 ảnh" }).click()
  await expect(dialog).toBeHidden({ timeout: 15_000 })

  for (const n of [2, 3])
    await expect(
      page.getByRole("button", { name: `Phóng to ảnh ${n}` })
    ).toBeVisible({ timeout: 90_000 })
  await expect(page.getByText("Ảnh trong lô")).toBeVisible()
  // phones: the details are collapsed behind "Chi tiết lô"
  const details = page.getByRole("button", { name: /Chi tiết lô/ })
  if (await details.isVisible()) await details.click()
  await expect(page.getByText("Mô tả của ảnh tạo thêm")).toBeVisible()
  await expect(page.getByText(/^Ảnh 2-3 ·/)).toBeVisible()
  await expect(page.getByText("nam 40 tuổi, ngoài trời")).toBeVisible()
  await shot("after")
  expect(errors).toEqual([])
})
