// Batch page at 1440 and 390 px (GATEWAY_FAKE=1, real worker): a Studio batch of 1 whose note makes the fake gateway
// fail with no_image -> the failed tile offers "Thử lại" and "Sửa" -> "Sửa" opens "Sửa và tạo lại ảnh 1", a new note
// and ratio 1:1 -> image 1 is made again IN the batch (still 1 image) -> the brand button "Tạo tiếp" -> 2 more images
// at 9:16 -> the batch holds 3 images, the details list the edited prompt and every ratio. E2E_SHOT_DIR=<dir> also
// saves screenshots.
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

test("ảnh lỗi: sửa và tạo lại ngay trong lô, rồi tạo tiếp với tỉ lệ khác", async ({
  page,
}, info) => {
  test.setTimeout(240_000)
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
  // the fake gateway fails this prompt with no_image (src/server/gateways/fake.ts)
  await page.fill("#studio-note", "[fail:no_image]")
  await page.getByRole("button", { name: /^Tạo 1 ảnh$/ }).click()
  await page.waitForURL(/\/library\/[0-9a-f-]{36}$/, { timeout: 60_000 })

  // failed image: both actions stay in the batch
  const tile = page.locator('li[data-status="failed"]')
  await expect(tile).toBeVisible({ timeout: 90_000 })
  await expect(
    tile.getByRole("button", { name: "Thử lại ảnh 1" })
  ).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Thử lại 1 ảnh lỗi" })
  ).toBeVisible()
  await shot("failed")
  await tile.getByRole("button", { name: "Sửa và tạo lại ảnh 1" }).click()
  const edit = page.getByRole("dialog", { name: "Sửa và tạo lại ảnh 1" })
  await expect(edit).toBeVisible()
  await expect(edit.getByRole("textbox", { name: "Ghi chú thêm" })).toHaveValue(
    "[fail:no_image]"
  )
  await edit
    .getByRole("textbox", { name: "Ghi chú thêm" })
    .fill("nữ 25 tuổi, ngoài trời")
  await edit.getByRole("radio", { name: /^1:1/ }).click()
  await expect(edit.getByText(/Ảnh này dùng nội dung đã sửa/)).toBeVisible()
  await shot("edit-dialog")
  await edit.getByRole("button", { name: "Tạo lại ảnh này" }).click()
  await expect(edit).toBeHidden({ timeout: 15_000 })

  const first = page.locator("li[data-item-id]").first()
  await expect(
    page.getByRole("button", { name: "Phóng to ảnh 1" })
  ).toBeVisible({ timeout: 90_000 })
  await expect(page.locator("li[data-item-id]")).toHaveCount(1)
  expect(
    await first.evaluate((el) => getComputedStyle(el).aspectRatio)
  ).toMatch(/^1 \/ 1/)

  // finished batch: "Tạo tiếp" is the brand button
  const extend = page.getByRole("button", { name: "Tạo tiếp" })
  await expect(extend).toBeVisible({ timeout: 15_000 })
  await extend.click()
  const dialog = page.getByRole("dialog", { name: "Tạo tiếp trong lô này" })
  await expect(dialog).toBeVisible()
  // starts from the newest image: its edited note and ratio
  await expect(
    dialog.getByRole("textbox", { name: "Ghi chú thêm" })
  ).toHaveValue("nữ 25 tuổi, ngoài trời")
  await expect(dialog.getByRole("radio", { name: /^1:1/ })).toBeChecked()
  await dialog.getByRole("spinbutton").fill("2")
  await dialog.getByRole("radio", { name: /^9:16/ }).click()
  await shot("dialog")
  await dialog.getByRole("button", { name: "Tạo tiếp 2 ảnh" }).click()
  await expect(dialog).toBeHidden({ timeout: 15_000 })

  for (const n of [2, 3])
    await expect(
      page.getByRole("button", { name: `Phóng to ảnh ${n}` })
    ).toBeVisible({ timeout: 90_000 })
  await expect(page.locator("li[data-item-id]")).toHaveCount(3)
  expect(
    await page
      .locator("li[data-item-id]")
      .nth(2)
      .evaluate((el) => getComputedStyle(el).aspectRatio)
  ).toMatch(/^9 \/ 16/)
  // phones: the details are collapsed behind "Chi tiết lô"
  const details = page.getByRole("button", { name: /Chi tiết lô/ })
  if (await details.isVisible()) await details.click()
  await expect(page.getByText("Ảnh dùng mô tả khác")).toBeVisible()
  await expect(page.getByText(/^Ảnh 1-3 ·/)).toBeVisible()
  await expect(page.getByText(/1:1, 9:16$/).first()).toBeVisible()
  await shot("after")
  expect(errors).toEqual([])
})
