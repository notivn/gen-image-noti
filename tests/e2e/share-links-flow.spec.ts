// Share links end to end at 1440 and 390 px (fake gateway): create a batch of 1 image, then from the image menu create
// a public, a password and an account link; open each one in a SEPARATE anonymous browser context (no session cookie):
//   public   -> image shown, /image served with the strict headers
//   password -> form, wrong password refused, right password -> image (unlock cookie)
//   account  -> redirected to /login?next=/s/<token>
// then revoke the public link on /library/shares (dead at once: page + image 404) and expire the password link in the
// e2e database (dead too, even with a valid unlock cookie). Screenshots go to E2E_SHOTS_DIR when set.
import { createHash } from "node:crypto"
import path from "node:path"
import pg from "pg"
import sharp from "sharp"
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test"

import { openPicker } from "./support/studio"

const DATABASE_URL =
  process.env.E2E_DATABASE_URL ||
  `postgres://genimage:genimage_dev@127.0.0.1:${process.env.DEV_DB_PORT || 5434}/gen_image_e2e`

async function productPhoto(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200">
    <rect width="900" height="1200" fill="#eef3f8"/>
    <rect x="320" y="360" width="260" height="480" rx="60" fill="#1c7ed6"/>
  </svg>`
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer()
}

// E2E_COLOR_SCHEME=dark re-runs the same flow in dark mode (manual screenshot review)
const SCHEME = process.env.E2E_COLOR_SCHEME === "dark" ? "dark" : "light"
test.use({ colorScheme: SCHEME })

async function shot(page: Page, name: string, project: string) {
  const dir = process.env.E2E_SHOTS_DIR
  if (!dir) return
  // let dialogs / menus / the lightbox finish their open-close animations
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (a) =>
          a.playState !== "running" ||
          a.effect?.getTiming().iterations === Infinity
      )
  )
  await page.waitForTimeout(150)
  await page.screenshot({
    path: path.join(dir, `share-${project}-${SCHEME}-${name}.png`),
  })
}

async function sql<T extends pg.QueryResultRow>(
  text: string,
  values: unknown[]
): Promise<T[]> {
  const client = new pg.Client({ connectionString: DATABASE_URL })
  await client.connect()
  try {
    return (await client.query<T>(text, values)).rows
  } finally {
    await client.end()
  }
}

const hashOf = (url: string) =>
  createHash("sha256").update(url.split("/s/")[1]!).digest("hex")

async function anonymous(browser: Browser, baseURL: string, page: Page) {
  const ctx = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
    viewport: page.viewportSize() ?? undefined,
    locale: "vi-VN",
    colorScheme: SCHEME,
  })
  return ctx
}

/** Create a link from the share dialog that is open on the batch page; returns its URL. */
async function createLink(
  page: Page,
  mode: "Công khai" | "Cần mật khẩu" | "Người có tài khoản",
  password?: string
): Promise<string> {
  const dialog = page.getByRole("dialog", { name: /^Chia sẻ ảnh 1$/ })
  await expect(dialog).toBeVisible()
  const another = dialog.getByRole("button", { name: "Tạo thêm link khác" })
  if (await another.isVisible()) await another.click()
  await dialog.getByRole("radio", { name: mode }).click()
  if (password)
    await dialog.getByLabel("Mật khẩu xem ảnh", { exact: true }).fill(password)
  await dialog.getByRole("button", { name: "Tạo link", exact: true }).click()
  const field = dialog.getByRole("textbox", { name: "Link xem ảnh" })
  await expect(field).toHaveValue(/\/s\/[A-Za-z0-9_-]{43}$/)
  return field.inputValue()
}

async function expectDead(ctx: BrowserContext, url: string) {
  const p = await ctx.newPage()
  const res = await p.goto(url)
  expect(res?.status()).toBe(404)
  await expect(
    p.getByRole("heading", { name: "Link không còn hiệu lực" })
  ).toBeVisible()
  const img = await ctx.request.get(`${url}/image`)
  expect(img.status()).toBe(404)
  expect(await img.body()).toHaveLength(0)
  await p.close()
}

test("link chia sẻ: công khai, mật khẩu, cần tài khoản, thu hồi, hết hạn", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(240_000)
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`))

  // 1 finished image (fake gateway + real worker)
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

  // the lightbox offers the share action too (its toolbar must fit a 390 px phone)
  await page.getByRole("button", { name: "Phóng to ảnh 1" }).click()
  const lightbox = page.locator(".yarl__container")
  await expect(lightbox).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Link chia sẻ" })
  ).toBeInViewport()
  await shot(page, "lightbox", info.project.name)
  await page.keyboard.press("Escape")
  await expect(lightbox).toBeHidden()

  // image menu -> "Tạo link chia sẻ"
  await page.getByRole("button", { name: "Thao tác với ảnh 1" }).click()
  await page.getByRole("menuitem", { name: "Tạo link chia sẻ" }).click()
  await shot(page, "dialog", info.project.name)
  const publicUrl = await createLink(page, "Công khai")
  await shot(page, "created", info.project.name)
  const passwordUrl = await createLink(page, "Cần mật khẩu", "mat-khau-e2e-1")
  const accountUrl = await createLink(page, "Người có tài khoản")
  for (const u of [publicUrl, passwordUrl, accountUrl])
    expect(u.startsWith(baseURL!)).toBe(true)
  // the dialog lists the 3 links of this image
  await expect(
    page
      .getByRole("dialog")
      .getByRole("region", { name: "Link đang có của ảnh này" })
      .getByRole("listitem")
  ).toHaveCount(3)
  await shot(page, "dialog-links", info.project.name)
  await page.keyboard.press("Escape")

  const anon = await anonymous(browser, baseURL!, page)
  try {
    // public: no session needed, nothing internal on the page
    const pub = await anon.newPage()
    const res = await pub.goto(publicUrl)
    expect(res?.status()).toBe(200)
    expect(res?.headers()["referrer-policy"]).toBe("no-referrer")
    expect(res?.headers()["x-robots-tag"]).toContain("noindex")
    expect(res?.headers()["content-security-policy"]).toContain(
      "frame-ancestors 'none'"
    )
    await expect(
      pub.getByRole("img", { name: "Ảnh được chia sẻ" })
    ).toBeVisible()
    await expect(pub.getByRole("link", { name: "Tải ảnh" })).toBeVisible()
    const html = await pub.content()
    expect(html).not.toContain("/api/media")
    expect(html).toContain('name="robots"')
    await shot(pub, "public", info.project.name)
    const img = await anon.request.get(`${publicUrl}/image`)
    expect(img.status()).toBe(200)
    expect(img.headers()["content-type"]).toBe("image/jpeg")
    expect(img.headers()["cache-control"]).toContain("no-store")
    expect(img.headers()["x-content-type-options"]).toBe("nosniff")
    expect(img.headers()["content-disposition"]).toMatch(
      /^inline; filename="(IMG_\d{8}_\d{6}(_\d{1,3})?|image)\.jpg"$/
    )
    const dl = await anon.request.get(`${publicUrl}/image?download=1`)
    expect(dl.headers()["content-disposition"]).toMatch(/^attachment;/)
    // the signed-in app stays closed to the anonymous visitor
    await pub.goto("/library")
    await expect(pub).toHaveURL(/\/login/)
    await pub.close()

    // password: wrong -> refused, right -> image
    const pw = await anon.newPage()
    await pw.goto(passwordUrl)
    await expect(
      pw.getByRole("heading", { name: "Ảnh cần mật khẩu" })
    ).toBeVisible()
    expect((await anon.request.get(`${passwordUrl}/image`)).status()).toBe(404)
    await shot(pw, "password", info.project.name)
    await pw.getByLabel("Mật khẩu", { exact: true }).fill("sai-mat-khau-1")
    await pw.getByRole("button", { name: "Xem ảnh" }).click()
    await expect(
      pw.getByText("Mật khẩu không đúng. Kiểm tra lại rồi thử lần nữa.")
    ).toBeVisible()
    await pw.getByLabel("Mật khẩu", { exact: true }).fill("mat-khau-e2e-1")
    await pw.getByRole("button", { name: "Xem ảnh" }).click()
    await expect(
      pw.getByRole("img", { name: "Ảnh được chia sẻ" })
    ).toBeVisible()
    const unlock = (await anon.cookies()).find(
      (c) => c.name === "gi_share_unlock"
    )
    expect(unlock?.httpOnly).toBe(true)
    expect(unlock?.sameSite).toBe("Lax")
    expect(unlock?.path).toBe(new URL(passwordUrl).pathname)
    expect((await anon.request.get(`${passwordUrl}/image`)).status()).toBe(200)
    await pw.close()

    // account: anonymous -> login with a relative callback; the signed-in admin sees the image
    const acc = await anon.newPage()
    await acc.goto(accountUrl)
    await expect(acc).toHaveURL(
      `/login?next=${encodeURIComponent(new URL(accountUrl).pathname)}`
    )
    expect((await anon.request.get(`${accountUrl}/image`)).status()).toBe(404)
    await acc.close()
    await page.goto(accountUrl)
    await expect(
      page.getByRole("img", { name: "Ảnh được chia sẻ" })
    ).toBeVisible()

    // revoke the public link on /library/shares
    const [pubRow] = await sql<{ id: string }>(
      "select id from share_links where token_hash = $1",
      [hashOf(publicUrl)]
    )
    await page.goto("/library/shares")
    const row = page.locator(`[data-share-link-id="${pubRow!.id}"]`)
    await expect(row).toBeVisible()
    await shot(page, "list", info.project.name)
    await row.getByRole("button", { name: "Thao tác với link" }).click()
    await page.getByRole("menuitem", { name: "Thu hồi" }).click()
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Thu hồi link" })
      .click()
    await expect(row.getByText("Đã thu hồi")).toBeVisible()
    await shot(page, "list-revoked", info.project.name)
    await expectDead(anon, publicUrl)

    // expire the password link: dead even with the unlock cookie
    await sql(
      "update share_links set expires_at = now() - interval '1 second' where token_hash = $1",
      [hashOf(passwordUrl)]
    )
    await expectDead(anon, passwordUrl)

    // a malformed / unknown token looks exactly the same
    await expectDead(anon, `${baseURL}/s/${"A".repeat(43)}`)
  } finally {
    await anon.close()
  }

  expect(errors).toEqual([])
})
