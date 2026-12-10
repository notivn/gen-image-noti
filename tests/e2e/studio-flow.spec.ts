// /studio editor layout at 1440 and 390 px: canvas + add-on slots + settings panel, screenshots light / dark in both
// modes, and starring a prompt template (starred first in the picker, kept after a reload, then unstarred).
import sharp from "sharp"
import { expect, test } from "@playwright/test"

import { openPicker, slot } from "./support/studio"

async function productPhoto(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200">
    <rect width="900" height="1200" fill="#f3efe8"/>
    <rect x="300" y="380" width="300" height="460" rx="40" fill="#1c7ed6"/>
    <rect x="360" y="300" width="180" height="100" rx="20" fill="#343a40"/>
  </svg>`
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer()
}

test("bố cục Tạo ảnh: canvas, thành phần, bảng cài đặt", async ({
  page,
}, info) => {
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`))

  await page.goto("/studio")
  await expect(slot(page, "Prompt mẫu")).toBeVisible()
  await expect(slot(page, "Ảnh nền")).toBeVisible()
  await expect(slot(page, "Nhân vật")).toHaveCount(0)
  await page.screenshot({
    path: info.outputPath("studio-empty.png"),
    fullPage: true,
  })

  await page.setInputFiles("#studio-feedback-photo", {
    name: "san-pham.jpg",
    mimeType: "image/jpeg",
    buffer: await productPhoto(),
  })
  await expect(page.getByRole("button", { name: "Tô đồ vật" })).toBeVisible({
    timeout: 30_000,
  })
  // the photo stays inside its stage (no full-width stretch)
  const img = page.getByRole("img", { name: /Ảnh đã tải lên - Ảnh gốc/ })
  const box = (await img.boundingBox())!
  expect(box.height).toBeLessThanOrEqual(520)
  await page.screenshot({
    path: info.outputPath("studio-photo.png"),
    fullPage: true,
  })
  await page.emulateMedia({ colorScheme: "dark" })
  await page.screenshot({
    path: info.outputPath("studio-photo-dark.png"),
    fullPage: true,
  })
  await page.emulateMedia({ colorScheme: "light" })

  // desktop: three columns side by side (photo | Thành phần + Ghi chú | Xuất ảnh), tops aligned
  if (info.project.name === "smoke-1440") {
    const photoBox = (await page.locator("#field-photo").boundingBox())!
    const slotsBox = (await page
      .getByRole("group", { name: "Thành phần" })
      .boundingBox())!
    const outBox = (await page
      .getByRole("complementary", { name: "Xuất ảnh" })
      .boundingBox())!
    expect(photoBox.x + photoBox.width).toBeLessThan(slotsBox.x)
    expect(slotsBox.x + slotsBox.width).toBeLessThan(outBox.x)
    expect(Math.abs(photoBox.y - slotsBox.y)).toBeLessThan(2)
    expect(Math.abs(photoBox.y - outBox.y)).toBeLessThan(2)
    // xl and up: the three cards end at the same line, near the bottom of the screen (no empty half screen)
    for (const [width, height] of [
      [2560, 1243],
      [1920, 1080],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height })
      const bottom = async (l: ReturnType<typeof page.locator>) => {
        const b = (await l.boundingBox())!
        return b.y + b.height
      }
      const photoBottom = await bottom(page.locator("#field-photo"))
      const outBottom = await bottom(
        page.getByRole("complementary", { name: "Xuất ảnh" })
      )
      const textBottom = await bottom(page.locator("#field-note"))
      expect(Math.abs(photoBottom - outBottom)).toBeLessThan(2)
      expect(Math.abs(photoBottom - textBottom)).toBeLessThan(2)
      expect(photoBottom).toBeGreaterThan(height - 120)
      await page.screenshot({
        path: info.outputPath(`studio-photo-${width}.png`),
      })
    }
    await page.setViewportSize({ width: 1100, height: 900 })
    await page.screenshot({
      path: info.outputPath("studio-photo-1100.png"),
      fullPage: true,
    })
    await page.setViewportSize({ width: 1440, height: 900 })
  }

  // submitting without a template in compose is fine; feedback needs a photo only (a template is preselected)
  await page.goto("/studio?mode=compose")
  await expect(slot(page, "Nhân vật")).toBeVisible()
  await page.screenshot({
    path: info.outputPath("studio-compose.png"),
    fullPage: true,
  })
  // compose without a character: the required slot shows the error
  await expect(async () => {
    await page.getByRole("button", { name: /^Tạo \d+ ảnh$/ }).click()
    await expect(slot(page, "Nhân vật")).toHaveAccessibleDescription(/.+/, {
      timeout: 2_000,
    })
  }).toPass({ timeout: 30_000 })
  await page.screenshot({ path: info.outputPath("studio-compose-errors.png") })

  expect(errors).toEqual([])
})

test("gắn sao prompt mẫu: hiện đầu tiên, giữ sau khi tải lại", async ({
  page,
}, info) => {
  test.setTimeout(60_000)
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`))

  await page.goto("/studio")
  let dialog = await openPicker(page, "Prompt mẫu")
  // star the third template of the list
  const starBtn = dialog.getByRole("button", { name: /^Gắn sao / }).nth(2)
  const label = (await starBtn.getAttribute("aria-label"))!
  const name = label.replace(/^Gắn sao /, "")
  await starBtn.click()
  const unstar = dialog.getByRole("button", { name: `Bỏ sao ${name}` })
  await expect(unstar).toHaveAttribute("aria-pressed", "true")
  await expect(dialog.getByText("Đã gắn sao")).toBeVisible()
  // the starred one is now the first card
  await expect(
    dialog.getByRole("button", { name: /^(Gắn|Bỏ) sao / }).first()
  ).toHaveAccessibleName(`Bỏ sao ${name}`)
  await page.screenshot({
    path: info.outputPath("studio-templates-starred.png"),
  })

  // kept on the server: after a reload it is still first
  await page.waitForTimeout(500)
  await page.reload()
  dialog = await openPicker(page, "Prompt mẫu")
  await expect(
    dialog.getByRole("button", { name: /^(Gắn|Bỏ) sao / }).first()
  ).toHaveAccessibleName(`Bỏ sao ${name}`)

  // unstar (leave the shared e2e data as it was)
  await dialog.getByRole("button", { name: `Bỏ sao ${name}` }).click()
  await expect(
    dialog.getByRole("button", { name: `Gắn sao ${name}` })
  ).toHaveAttribute("aria-pressed", "false")
  await page.waitForTimeout(500)

  expect(errors).toEqual([])
})
