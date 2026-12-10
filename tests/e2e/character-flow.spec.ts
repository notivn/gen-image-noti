// Kho -> Nhân vật with several sample photos (poses), at 1440 and 390 px: add a character with 3 photos picked at once,
// see the "3 ảnh mẫu" badge, swipe its photos in the lightbox, then edit: make photo 2 the cover and remove one.
import { randomUUID } from "node:crypto"
import sharp from "sharp"
import { expect, test } from "@playwright/test"

async function personPhoto(color: string): Promise<Buffer> {
  // a plain placeholder "person": coloured shapes on a light background (no real face)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800">
    <rect width="600" height="800" fill="#eef1f4"/>
    <circle cx="300" cy="260" r="110" fill="${color}"/>
    <rect x="170" y="400" width="260" height="360" rx="80" fill="${color}"/>
  </svg>`
  return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer()
}

test("thêm nhân vật 3 ảnh mẫu, xem lightbox, đổi đại diện và bớt ảnh", async ({
  page,
}, info) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`))
  const name = `E2E dáng ${randomUUID().slice(0, 6)}`

  await page.goto("/assets?tab=characters")
  await page.getByRole("button", { name: "Thêm nhân vật" }).first().click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toBeVisible()
  await page.setInputFiles("#character-file", [
    {
      name: "dang-1.jpg",
      mimeType: "image/jpeg",
      buffer: await personPhoto("#d9480f"),
    },
    {
      name: "dang-2.jpg",
      mimeType: "image/jpeg",
      buffer: await personPhoto("#1c7ed6"),
    },
    {
      name: "dang-3.jpg",
      mimeType: "image/jpeg",
      buffer: await personPhoto("#2b8a3e"),
    },
  ])
  await expect(dialog.getByRole("button", { name: /^Bỏ ảnh \d$/ })).toHaveCount(
    3
  )
  await expect(dialog.getByText("Đại diện")).toBeVisible()
  await dialog.locator("#character-name").fill(name)
  await page.screenshot({
    path: info.outputPath("character-dialog.png"),
    fullPage: false,
  })
  await dialog.getByRole("button", { name: "Lưu nhân vật" }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })

  const tile = page.getByRole("listitem").filter({ hasText: name })
  await expect(tile.getByText("3 ảnh mẫu")).toBeVisible()
  await page.screenshot({ path: info.outputPath("character-grid.png") })

  // the tile opens the character's own photos
  await tile.getByRole("button", { name: `Phóng to ảnh ${name}` }).click()
  const lightbox = page.locator(".yarl__container")
  await expect(lightbox).toBeVisible()
  await expect(page.locator(".yarl__slide img")).not.toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(lightbox).toBeHidden()

  // edit: photo 2 becomes the cover, photo 3 goes
  await tile.getByRole("button", { name: /^Thao tác/ }).click()
  await page.getByRole("menuitem", { name: "Sửa" }).click()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole("button", { name: /^Bỏ ảnh \d$/ })).toHaveCount(
    3
  )
  await dialog.getByRole("button", { name: "Đặt ảnh 2 làm đại diện" }).click()
  await dialog.getByRole("button", { name: "Bỏ ảnh 3" }).click()
  await expect(dialog.getByRole("button", { name: /^Bỏ ảnh \d$/ })).toHaveCount(
    2
  )
  await dialog.getByRole("button", { name: "Lưu thay đổi" }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })
  await expect(tile.getByText("2 ảnh mẫu")).toBeVisible()

  expect(errors).toEqual([])
})
