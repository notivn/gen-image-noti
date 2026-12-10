// Kho -> Ảnh nền at 1440 and 390 px with the fake gateway: add a background with 2 angles and a label, open the
// studio from its "Dùng để tạo ảnh" link (pre-selected), create a 1-image feedback batch and see the background among
// the batch inputs.
import { randomUUID } from "node:crypto"
import sharp from "sharp"
import { expect, test } from "@playwright/test"

import { openPicker, slot } from "./support/studio"

async function roomPhoto(color: string): Promise<Buffer> {
  // a plain "room": floor, wall and a coloured sofa block (no people)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="700">
    <rect width="1000" height="700" fill="#e9e4dc"/>
    <rect y="480" width="1000" height="220" fill="#b08968"/>
    <rect x="300" y="360" width="400" height="160" rx="30" fill="${color}"/>
  </svg>`
  return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer()
}

async function productPhoto(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000">
    <rect width="800" height="1000" fill="#f3efe8"/>
    <rect x="280" y="320" width="240" height="380" rx="40" fill="#1c7ed6"/>
  </svg>`
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer()
}

test("ảnh nền: thêm vào Kho, chọn sẵn ở Tạo ảnh, lô có ảnh nền", async ({
  page,
}, info) => {
  test.setTimeout(150_000)
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`))
  const run = randomUUID().slice(0, 5)
  const name = `Phòng khách ${run}`
  const label = `Trong nhà ${run}`

  await page.goto("/assets?tab=backgrounds")
  await expect(page.getByRole("tab", { name: /Ảnh nền/ })).toHaveAttribute(
    "aria-selected",
    "true"
  )
  await page.getByRole("button", { name: "Thêm ảnh nền" }).first().click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toBeVisible()
  await page.setInputFiles("#character-file", [
    {
      name: "goc-1.jpg",
      mimeType: "image/jpeg",
      buffer: await roomPhoto("#2b8a3e"),
    },
    {
      name: "goc-2.jpg",
      mimeType: "image/jpeg",
      buffer: await roomPhoto("#ae3ec9"),
    },
  ])
  await expect(dialog.getByRole("button", { name: /^Bỏ ảnh \d$/ })).toHaveCount(
    2
  )
  await dialog.locator("#character-name").fill(name)
  await dialog.locator("#character-tags").fill(label)
  await dialog.getByRole("button", { name: "Thêm", exact: true }).click()
  await page.screenshot({ path: info.outputPath("background-dialog.png") })
  await dialog.getByRole("button", { name: "Lưu ảnh nền" }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })

  const tile = page
    .getByRole("list", { name: "Danh sách ảnh nền" })
    .getByRole("listitem")
    .filter({ hasText: name })
  await expect(tile.getByText("2 góc chụp")).toBeVisible()
  await expect(tile.getByText(label)).toBeVisible()
  await page.screenshot({ path: info.outputPath("background-grid.png") })

  // "Dùng để tạo ảnh" -> studio with the background pre-selected
  await tile.getByRole("link", { name: "Dùng để tạo ảnh" }).click()
  await page.waitForURL(/\/studio\?background=/)
  // the slot shows it; the picker has it ticked
  await expect(slot(page, "Ảnh nền")).toHaveAccessibleName(
    new RegExp(`^Ảnh nền: ${name}\\.`)
  )
  const bgDialog = await openPicker(page, "Ảnh nền")
  await expect(
    bgDialog.getByRole("radio", { name: new RegExp(`Ảnh nền ${name}`) })
  ).toHaveAttribute("aria-checked", "true")
  await page.screenshot({
    path: info.outputPath("studio-background-picker.png"),
  })
  await bgDialog.getByRole("button", { name: "Xong" }).click()
  await expect(bgDialog).toBeHidden()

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
  await page.screenshot({ path: info.outputPath("studio-background.png") })
  await page.getByRole("button", { name: /^Tạo 1 ảnh$/ }).click()

  await page.waitForURL(/\/library\/[0-9a-f-]{36}$/, { timeout: 60_000 })
  await expect(
    page.getByRole("button", { name: "Phóng to ảnh 1" })
  ).toBeVisible({ timeout: 90_000 })
  await expect(page.getByText(name).first()).toBeAttached()

  // back to "Không dùng ảnh nền" works too
  await page.goto("/studio")
  const again = await openPicker(page, "Ảnh nền")
  await again.getByRole("radio", { name: "Không dùng ảnh nền" }).click()
  await expect(again).toBeHidden()
  await expect(slot(page, "Ảnh nền")).toHaveAccessibleName(
    /^Ảnh nền: Không dùng ảnh nền\./
  )

  expect(errors).toEqual([])
})
