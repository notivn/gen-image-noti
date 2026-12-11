// "Ghép UGC" with several products (ugc-compose.md "Nhiều sản phẩm"): add a 2nd product, the unpainted one is flagged
// and blocks the submit, paint it, name it, pick a one-off person, submit, and the batch page lists both products.
// Screenshots at 390 and 1440 (light + dark).
import sharp from "sharp"
import { expect, test, type Page } from "@playwright/test"

import { openPicker } from "./support/studio"

async function photo(color: string, w = 900, h = 1200): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <rect width="${w}" height="${h}" fill="#f3efe8"/>
    <rect x="${w * 0.3}" y="${h * 0.3}" width="${w * 0.4}" height="${h * 0.4}" rx="40" fill="${color}"/>
  </svg>`
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer()
}

/** the painter is open on a product: paint a stroke across the middle and confirm */
async function paint(page: Page) {
  const painter = page.getByRole("dialog", { name: "Tô vùng đồ vật" })
  await expect(painter).toBeVisible({ timeout: 30_000 })
  const stage = painter.getByRole("application", {
    name: "Vùng vẽ: kéo để tô lên đồ vật",
  })
  // the photo is drawn once loaded
  await expect(stage.locator("img")).toBeVisible({ timeout: 15_000 })
  const box = (await stage.boundingBox())!
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await page.mouse.move(cx - 30, cy - 20)
  await page.mouse.down()
  await page.mouse.move(cx + 30, cy + 20, { steps: 10 })
  await page.mouse.up()
  await painter.getByRole("button", { name: "Xong" }).click()
  await expect(painter).toBeHidden({ timeout: 15_000 })
}

test("Ghép UGC nhiều sản phẩm: thêm, tô từng ảnh, đặt tên, tạo lô", async ({
  page,
}, info) => {
  test.setTimeout(150_000)
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`))
  const shot = (name: string) =>
    page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })

  await page.goto("/studio?mode=compose")
  // a fresh form (no restored draft of another test)
  await page.evaluate(() => sessionStorage.clear())
  await page.reload()

  const strip = page.getByRole("group", { name: "Sản phẩm trong ảnh" })
  await expect(strip).toBeVisible()
  await expect(strip.getByText("1/6")).toHaveCount(0) // the count sits over the row, not in it
  await expect(page.getByText("1/6")).toBeVisible()
  const add = page.getByRole("button", { name: "Thêm sản phẩm" })
  // nothing to add before the first product has a photo
  await expect(add).toBeDisabled()

  // product 1: upload -> the painter opens by itself -> paint -> name it
  await page.setInputFiles("#studio-compose-photo", {
    name: "ao.jpg",
    mimeType: "image/jpeg",
    buffer: await photo("#1c7ed6"),
  })
  await paint(page)
  await expect(
    page.getByRole("button", { name: "Sản phẩm 1, đã tô" })
  ).toBeVisible({ timeout: 15_000 })
  await page.getByLabel("Tên sản phẩm (không bắt buộc)").fill("áo sơ mi xanh")

  // product 2: added, uploaded, painter closed without painting -> flagged
  await expect(add).toBeEnabled()
  await add.click()
  await expect(page.getByText("2/6")).toBeVisible()
  await expect(page.getByLabel("Tên sản phẩm (không bắt buộc)")).toHaveCount(0)
  await page.setInputFiles("#studio-compose-photo", {
    name: "tui.jpg",
    mimeType: "image/jpeg",
    buffer: await photo("#c2255c", 800, 800),
  })
  const painter = page.getByRole("dialog", { name: "Tô vùng đồ vật" })
  await expect(painter).toBeVisible({ timeout: 30_000 })
  await painter.getByRole("button", { name: "Huỷ" }).click()
  await expect(painter).toBeHidden()
  await expect(
    page.getByRole("button", { name: "Sản phẩm 2, chưa tô" })
  ).toBeVisible({ timeout: 15_000 })
  await expect(
    page.getByText("Chưa tô vùng. Khi có từ 2 sản phẩm")
  ).toBeVisible()
  await page.getByLabel("Tên sản phẩm (không bắt buộc)").fill("túi xách")
  // switching back shows product 1's own name
  await page.getByRole("button", { name: /^Sản phẩm 1, áo sơ mi xanh/ }).click()
  await expect(page.getByLabel("Tên sản phẩm (không bắt buộc)")).toHaveValue(
    "áo sơ mi xanh"
  )
  await page.getByRole("button", { name: /^Sản phẩm 2, túi xách/ }).click()

  // a one-off person + a scene
  const dialog = await openPicker(page, "Nhân vật")
  await dialog.getByRole("radio", { name: "Tải nhân vật mới" }).click()
  await dialog.locator("#studio-character-upload").setInputFiles({
    name: "nguoi.jpg",
    mimeType: "image/jpeg",
    buffer: await photo("#e8590c", 600, 800),
  })
  await expect(dialog.getByRole("img").first()).toBeVisible({
    timeout: 30_000,
  })
  await dialog.getByRole("button", { name: "Xong" }).click()
  await expect(dialog).toBeHidden()
  await page.locator("#studio-scene").fill("đang dạo phố")

  // submit with product 2 unpainted: refused on the client, nothing created
  const submit = page.getByRole("button", { name: /^Tạo \d+ ảnh$/ })
  await submit.click()
  await expect(page.getByText("Sản phẩm 2 chưa tô vùng").first()).toBeVisible()
  expect(page.url()).toContain("/studio")
  await shot("multi-product-unpainted")

  // paint product 2 from the canvas toolbar, then submit
  await page.getByRole("button", { name: "Tô đồ vật" }).click()
  await paint(page)
  await expect(
    page.getByRole("button", { name: "Sản phẩm 2, túi xách, đã tô" })
  ).toBeVisible({ timeout: 15_000 })
  await page.locator("#field-products").scrollIntoViewIfNeeded()
  await shot("multi-product-ready")
  await page.emulateMedia({ colorScheme: "dark" })
  await shot("multi-product-ready-dark")
  await page.emulateMedia({ colorScheme: "light" })

  await submit.click()
  await page.waitForURL(/\/library\/[0-9a-f-]{36}$/, { timeout: 30_000 })
  // the batch lists both products with their names among its inputs (phones: "Chi tiết lô" starts collapsed)
  const details = page.getByRole("button", { name: /^Chi tiết lô/ })
  if (
    info.project.name === "smoke-390" &&
    (await details.getAttribute("aria-expanded")) === "false"
  )
    await details.click()
  await expect(page.getByText("Sản phẩm 1 · áo sơ mi xanh")).toBeVisible({
    timeout: 15_000,
  })
  await expect(page.getByText("Sản phẩm 2 · túi xách")).toBeVisible()
  await shot("multi-product-batch")

  expect(errors).toEqual([])
})
