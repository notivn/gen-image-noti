// Kho -> Logo, free placement (1440 and 390 px): upload a logo, quick align to the middle of the image, drag the logo
// near the line between two cells (it snaps onto it), move it with the arrow keys, save, reopen: the position is kept.
// Screenshots go to E2E_SHOTS_DIR when set (manual review), never to the repo.
import { randomUUID } from "node:crypto"
import path from "node:path"
import sharp from "sharp"
import { expect, test, type Page } from "@playwright/test"

async function logoPng(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="120">
    <rect x="4" y="4" width="392" height="112" rx="24" fill="#e03131"/>
    <circle cx="70" cy="60" r="34" fill="#fff"/>
  </svg>`
  return sharp(Buffer.from(svg)).png().toBuffer()
}

async function shot(page: Page, name: string, project: string) {
  const dir = process.env.E2E_SHOTS_DIR
  if (!dir) return
  await page.screenshot({ path: path.join(dir, `${project}-${name}.png`) })
}

test("đặt logo tự do: căn giữa, kéo bắt dính giữa 2 ô, phím mũi tên, lưu và mở lại", async ({
  page,
}, info) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`))
  const name = `E2E logo ${randomUUID().slice(0, 6)}`

  await page.goto("/assets/logos/new")
  await page.setInputFiles("#logo-file", {
    name: "logo.png",
    mimeType: "image/png",
    buffer: await logoPng(),
  })
  const handle = page.getByRole("button", { name: /^Logo\. Kéo để di chuyển/ })
  await expect(handle).toBeVisible()
  await page.getByLabel("Tên mẫu").fill(name)

  // quick align: middle of the image on both axes
  await page.getByRole("button", { name: "Căn ngang: Giữa" }).click()
  await page.getByRole("button", { name: "Căn dọc: Giữa" }).click()
  const status = page.getByText(/^Tâm logo: ngang \d+%, dọc \d+%$/).first()
  await expect(status).toHaveText("Tâm logo: ngang 50%, dọc 50%")
  await expect(
    page.getByRole("button", { name: "Căn ngang: Giữa" })
  ).toHaveAttribute("aria-pressed", "true")
  await shot(page, "center", info.project.name)

  // drag the logo to just right of the line between columns 2 and 3 (x = 2/6): it snaps onto the line
  const preview = page.getByRole("img", { name: "Ảnh mẫu để xem trước logo" })
  // the align buttons sit lower on phones: bring the preview back on screen first
  await preview.scrollIntoViewIfNeeded()
  const box = (await preview.boundingBox())!
  const from = (await handle.boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    box.x + box.width * (2 / 6 + 0.006),
    box.y + box.height * 0.7,
    { steps: 8 }
  )
  await shot(page, "dragging", info.project.name)
  await page.mouse.up()
  await expect(status).toHaveText(/^Tâm logo: ngang 33%, dọc 7\d%$/)

  // arrow keys: 1% per press
  await handle.focus()
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("ArrowUp")
  const after = (await status.textContent())!
  const dy = Number(after.match(/dọc (\d+)%/)![1])
  expect(dy).toBeGreaterThanOrEqual(67)
  expect(dy).toBeLessThanOrEqual(78)

  await page.getByRole("button", { name: "Lưu mẫu logo" }).click()
  await page.waitForURL(/\/assets\?tab=logos/)
  await page.getByRole("link", { name }).click()
  await page.waitForURL(/\/assets\/logos\/[0-9a-f-]{36}$/)
  await expect(
    page.getByText(/^Tâm logo: ngang \d+%, dọc \d+%$/).first()
  ).toHaveText(after)
  await shot(page, "reopened", info.project.name)

  expect(errors).toEqual([])
})
