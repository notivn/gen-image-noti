// Character labels and the prompt library, at 1440 and 390 px: type a new label while adding the first character,
// create two more in Kho -> Nhân vật -> Quản lý nhãn, add 5 characters ticking a label each, filter the Kho grid by label, then on Tạo ảnh (ghép) filter the characters by
// label and by typed text, and the prompt templates (library seeded on first visit) by the "Nam" label.
import { randomUUID } from "node:crypto"
import sharp from "sharp"
import { expect, test, type Page } from "@playwright/test"

import { openPicker, slot } from "./support/studio"

async function personPhoto(color: string): Promise<Buffer> {
  // a plain placeholder "person": coloured shapes on a light background (no real face)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800">
    <rect width="600" height="800" fill="#eef1f4"/>
    <circle cx="300" cy="260" r="110" fill="${color}"/>
    <rect x="170" y="400" width="260" height="360" rx="80" fill="${color}"/>
  </svg>`
  return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer()
}

const COLORS = [
  "#d9480f",
  "#1c7ed6",
  "#2b8a3e",
  "#ae3ec9",
  "#f59f00",
  "#495057",
]

async function addCharacter(
  page: Page,
  name: string,
  tag: string,
  i: number,
  typeNewTag = false
) {
  await page.getByRole("button", { name: "Thêm nhân vật" }).first().click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toBeVisible()
  await page.setInputFiles("#character-file", {
    name: `nv-${i}.jpg`,
    mimeType: "image/jpeg",
    buffer: await personPhoto(COLORS[i % COLORS.length]!),
  })
  await expect(dialog.getByRole("button", { name: /^Bỏ ảnh \d$/ })).toHaveCount(
    1
  )
  await dialog.locator("#character-name").fill(name)
  const chip = dialog
    .getByRole("group", { name: "Nhãn" })
    .getByRole("button", { name: tag, exact: true })
  if (typeNewTag) {
    // a label that is not in the catalog yet: typed, then "Thêm" (joins the catalog on save)
    await dialog.locator("#character-tags").fill(tag)
    await dialog.getByRole("button", { name: "Thêm", exact: true }).click()
  } else {
    await chip.click()
  }
  await expect(chip).toHaveAttribute("aria-pressed", "true")
  await dialog.getByRole("button", { name: "Lưu nhân vật" }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })
}

test("nhãn nhân vật: tạo, gắn, lọc ở Kho và ở Tạo ảnh; lọc prompt mẫu", async ({
  page,
}, info) => {
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`))
  // letters only: the search below types the character's number, which must not also match the run id
  const run = Array.from(
    randomUUID().replace(/-/g, ""),
    (c) => "abcdefghijklmnop"[parseInt(c, 16)]
  )
    .join("")
    .slice(0, 5)
  const tagA = `Công sở ${run}`
  const tagB = `Năng động ${run}`

  const tagC = `Trung niên ${run}`
  const names = Array.from({ length: 6 }, (_, i) => `NV ${run} ${i + 1}`)

  // 1. first character with a brand-new label typed in its dialog
  await page.goto("/assets?tab=characters")
  await addCharacter(page, names[0]!, tagA, 0, true)

  // 2. two more labels at once in the label manager
  await page.getByRole("button", { name: "Quản lý nhãn" }).click()
  const manager = page.getByRole("dialog")
  await manager.locator("#character-tag-new").fill(`${tagB}, ${tagC}`)
  await manager.getByRole("button", { name: "Thêm", exact: true }).click()
  const list = manager.getByRole("list", { name: "Danh sách nhãn" })
  for (const tag of [tagA, tagB, tagC]) {
    await expect(list.getByText(tag, { exact: true })).toBeVisible()
  }
  await page.screenshot({ path: info.outputPath("tag-manager.png") })
  await page.keyboard.press("Escape")
  await expect(manager).toBeHidden()

  // 3. five more characters, ticking an existing label in the dialog
  for (const [i, name] of names.entries()) {
    if (i > 0) await addCharacter(page, name, i < 3 ? tagA : tagB, i)
  }

  // 4. Kho grid: filter by label A
  const grid = page.getByRole("list", { name: "Danh sách nhân vật" })
  await page
    .getByRole("group", { name: "Lọc theo nhãn" })
    .getByRole("button", { name: tagA })
    .click()
  for (const [i, name] of names.entries()) {
    const tile = grid.getByRole("listitem").filter({ hasText: name })
    if (i < 3) await expect(tile).toBeVisible()
    else await expect(tile).toHaveCount(0)
  }
  await expect(
    page
      .getByRole("group", { name: "Lọc theo nhãn" })
      .getByRole("button", { name: "Tất cả" })
  ).toHaveAttribute("aria-pressed", "false")
  await page.screenshot({ path: info.outputPath("assets-filtered.png") })

  // 5. Tạo ảnh (ghép): characters by typed text, then by label B
  await page.goto("/studio?mode=compose")
  const charDialog = await openPicker(page, "Nhân vật")
  const picker = charDialog.getByRole("radiogroup", { name: "Nhân vật" })
  const search = charDialog.getByRole("searchbox", { name: "Tìm nhân vật" })
  // typing before hydration is reset by React: type again until the filter applies
  await expect(async () => {
    await search.fill(`nv ${run} 5`)
    await expect(
      picker.getByRole("radio", { name: `Nhân vật ${names[0]}` })
    ).toHaveCount(0, { timeout: 2_000 })
  }).toPass({ timeout: 30_000 })
  await expect(
    picker.getByRole("radio", { name: `Nhân vật ${names[4]}` })
  ).toBeVisible()
  await search.fill("")
  await charDialog
    .getByRole("group", { name: "Lọc theo nhãn" })
    .getByRole("button", { name: tagB })
    .click()
  await expect(
    picker.getByRole("radio", { name: `Nhân vật ${names[3]}` })
  ).toBeVisible()
  await expect(
    picker.getByRole("radio", { name: `Nhân vật ${names[1]}` })
  ).toHaveCount(0)
  await page.screenshot({ path: info.outputPath("studio-characters.png") })
  // picking from the Kho closes the dialog; the slot shows the character
  await picker.getByRole("radio", { name: `Nhân vật ${names[3]}` }).click()
  await expect(charDialog).toBeHidden()
  await expect(slot(page, "Nhân vật")).toHaveAccessibleName(
    new RegExp(`^Nhân vật: ${names[3]}\\.`)
  )

  // 6. prompt templates: the library is there, "Nam" keeps only male templates
  const tplDialog = await openPicker(page, "Prompt mẫu")
  const templates = tplDialog.getByRole("radiogroup", { name: "Prompt mẫu" })
  await tplDialog
    .getByRole("group", { name: "Lọc theo nhãn" })
    .filter({ has: page.getByRole("button", { name: /^Thời trang/ }) })
    .getByRole("button", { name: /^Nam\b/ })
    .click()
  await expect(
    templates.getByRole("radio", { name: /Ghép - Nam - Giày/ })
  ).toBeVisible()
  await expect(templates.getByRole("radio", { name: /Ghép - Nữ/ })).toHaveCount(
    0
  )
  await page.screenshot({ path: info.outputPath("studio-templates.png") })
  await page.emulateMedia({ colorScheme: "dark" })
  await page.screenshot({ path: info.outputPath("studio-templates-dark.png") })

  expect(errors).toEqual([])
})
