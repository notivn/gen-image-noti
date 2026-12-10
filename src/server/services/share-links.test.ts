// Share links against the test database: who may create / list / change links, every way a link dies (revoke, delete,
// expiry, deleted batch / image, banned creator), the password flow (unlock cookie, version bump, rate limit), the
// current-version rule (a later logo version is what the link shows) and the activity log (no token, no password).
import { randomUUID } from "node:crypto"
import { and, eq, inArray, sql } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { db, withTx } from "@/server/db"
import {
  activityLog,
  appSettings,
  outputVersions,
  shareLinks,
  user,
  verification,
} from "@/server/db/schema"
import {
  holdTestLock,
  isTestDbReady,
  TEAM_SETTING_TEST_LOCK,
} from "@/server/db/test-utils"
import { setSetting } from "@/server/settings/app-settings"
import { unlockCookieKey } from "@/server/share/unlock-cookie"
import { saveAsset } from "@/server/storage/media-store"

import { deleteBatch, deleteItems } from "./library"
import {
  makeBatch,
  makeOutputFiles,
  makeUsers,
  removeUsers,
  type FixtureUser,
} from "./library-test-fixtures"
import {
  checkShareAccess,
  createShareLink,
  deleteShareLink,
  listItemShareLinks,
  listShareLinks,
  recordShareView,
  resolveShareToken,
  revokeShareLink,
  ShareLinkError,
  unlockShareLink,
  updateShareLink,
  UNLOCK_MAX_PER_IP,
  UNLOCK_MAX_PER_LINK,
  UNLOCK_WINDOW_MS,
} from "./share-links"

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 8)
const KEY = unlockCookieKey("test-secret-test-secret-test-secret-0000")
const anon = { signedIn: false, unlockCookie: null }

function tokenOf(url: string): string {
  return url.split("/s/")[1]!
}

describe.skipIf(!hasDb)("share links (DB)", () => {
  let releaseTeamLock: () => Promise<void> = async () => {}
  let alice: FixtureUser
  let bob: FixtureUser
  let admin: FixtureUser
  let aliceBatch: Awaited<ReturnType<typeof makeBatch>>

  beforeAll(async () => {
    releaseTeamLock = await holdTestLock(TEAM_SETTING_TEST_LOCK)
    await withTx((tx) =>
      setSetting(tx, "team_can_view", false, null, { log: false })
    )
    ;[alice, bob, admin] = await makeUsers(`share-${tag}`, [
      "staff",
      "staff",
      "admin",
    ])
    aliceBatch = await makeBatch(alice.id, [
      { status: "done" },
      { status: "done" },
      { status: "failed", errorCode: "timeout" },
    ])
  })

  afterAll(async () => {
    if (!hasDb) return
    await removeUsers([alice.id, bob.id, admin.id])
    await db.delete(appSettings).where(eq(appSettings.key, "team_can_view"))
    await releaseTeamLock()
  })

  const publicLink = (itemId: string, extra = {}) => ({
    itemId,
    mode: "public" as const,
    password: null,
    expiry: { kind: "never" as const },
    allowDownload: true,
    ...extra,
  })

  it("the batch owner creates a public link: 256-bit token, only its hash + a sealed copy stored", async () => {
    const created = await createShareLink(
      alice,
      publicLink(aliceBatch.itemIds[0]!)
    )
    const token = tokenOf(created.url)
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    const [row] = await db
      .select()
      .from(shareLinks)
      .where(eq(shareLinks.id, created.id))
    expect(row!.tokenHash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(row)).not.toContain(token)
    expect(row!.tokenEnc).toMatch(/^v1\./)

    const { access, share } = await checkShareAccess(token, anon, KEY)
    expect(access).toBe("ok")
    expect(share!.output!.kind).toBe("output")
    expect(share!.output!.mime).toBe("image/jpeg")

    // the owner gets the same URL back from the list (decrypted)
    const mine = await listShareLinks(alice)
    expect(mine.items.find((l) => l.id === created.id)?.url).toBe(created.url)

    const logs = await db
      .select()
      .from(activityLog)
      .where(
        and(
          eq(activityLog.action, "share.create"),
          eq(activityLog.targetId, created.id)
        )
      )
    expect(logs).toHaveLength(1)
    expect(logs[0]!.metadata).toMatchObject({
      itemId: aliceBatch.itemIds[0],
      mode: "public",
      expiresAt: null,
    })
    expect(JSON.stringify(logs[0])).not.toContain(token)
  })

  it("another staff member can neither create, list, update, revoke nor delete alice's links; an admin can", async () => {
    const itemId = aliceBatch.itemIds[1]!
    await expect(
      createShareLink(bob, publicLink(itemId))
    ).rejects.toMatchObject({ code: "not_found" })
    // team may view: still not manageable
    await withTx((tx) =>
      setSetting(tx, "team_can_view", true, null, { log: false })
    )
    await expect(
      createShareLink(bob, publicLink(itemId))
    ).rejects.toMatchObject({ code: "forbidden" })
    await expect(listItemShareLinks(bob, itemId)).rejects.toBeInstanceOf(
      ShareLinkError
    )
    await withTx((tx) =>
      setSetting(tx, "team_can_view", false, null, { log: false })
    )

    const link = await createShareLink(alice, publicLink(itemId))
    expect((await listShareLinks(bob)).items.map((l) => l.id)).not.toContain(
      link.id
    )
    for (const op of [
      () => revokeShareLink(bob, link.id),
      () => deleteShareLink(bob, link.id),
      () =>
        updateShareLink(bob, {
          linkId: link.id,
          mode: "account",
          password: null,
          expiry: { kind: "keep" },
          allowDownload: true,
        }),
    ])
      await expect(op()).rejects.toMatchObject({ code: "not_found" })

    // the admin sees every link and may manage it
    const all = await listShareLinks(admin)
    expect(all.items.map((l) => l.id)).toContain(link.id)
    const byAdmin = await createShareLink(admin, publicLink(itemId))
    expect((await listShareLinks(alice)).items.map((l) => l.id)).not.toContain(
      byAdmin.id
    )
    await updateShareLink(admin, {
      linkId: link.id,
      mode: "account",
      password: null,
      expiry: { kind: "in", amount: 2, unit: "hours" },
      allowDownload: false,
    })
    const token = tokenOf(link.url)
    expect((await checkShareAccess(token, anon, KEY)).access).toBe("login")
    expect(
      (
        await checkShareAccess(
          token,
          { signedIn: true, unlockCookie: null },
          KEY
        )
      ).access
    ).toBe("ok")
  })

  it("refuses unfinished images", async () => {
    await expect(
      createShareLink(alice, publicLink(aliceBatch.itemIds[2]!))
    ).rejects.toMatchObject({ code: "invalid_state" })
  })

  it("revoke: dead at once, row stays as revoked, cannot be edited; delete: row gone", async () => {
    const link = await createShareLink(
      alice,
      publicLink(aliceBatch.itemIds[0]!)
    )
    const token = tokenOf(link.url)
    await revokeShareLink(alice, link.id)
    expect((await checkShareAccess(token, anon, KEY)).access).toBe("gone")
    const list = await listShareLinks(alice, { filter: "revoked" })
    expect(list.items.find((l) => l.id === link.id)?.status).toBe("revoked")
    await expect(
      updateShareLink(alice, {
        linkId: link.id,
        mode: "public",
        password: null,
        expiry: { kind: "never" },
        allowDownload: true,
      })
    ).rejects.toMatchObject({ code: "invalid_state" })
    // revoked links are not listed in the image's dialog
    expect(
      (await listItemShareLinks(alice, aliceBatch.itemIds[0]!)).map((l) => l.id)
    ).not.toContain(link.id)

    await deleteShareLink(alice, link.id)
    expect(await resolveShareToken(token)).toBeNull()
    const actions = await db
      .select({ action: activityLog.action })
      .from(activityLog)
      .where(eq(activityLog.targetId, link.id))
    expect(actions.map((a) => a.action).sort()).toEqual([
      "share.create",
      "share.delete",
      "share.revoke",
    ])
  })

  it("an expired link is dead (and listed as expired)", async () => {
    const link = await createShareLink(
      alice,
      publicLink(aliceBatch.itemIds[0]!, {
        expiry: { kind: "in", amount: 5, unit: "minutes" },
      })
    )
    const token = tokenOf(link.url)
    expect((await checkShareAccess(token, anon, KEY)).access).toBe("ok")
    const later = new Date(Date.now() + 5 * 60_000 + 1000)
    expect((await checkShareAccess(token, anon, KEY, later)).access).toBe(
      "gone"
    )
    await db
      .update(shareLinks)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(shareLinks.id, link.id))
    expect((await checkShareAccess(token, anon, KEY)).access).toBe("gone")
    const expired = await listShareLinks(alice, { filter: "expired" })
    expect(expired.items.map((l) => l.id)).toContain(link.id)
  })

  it("a banned creator's links stop working", async () => {
    const link = await createShareLink(
      alice,
      publicLink(aliceBatch.itemIds[1]!)
    )
    const token = tokenOf(link.url)
    await db.update(user).set({ banned: true }).where(eq(user.id, alice.id))
    try {
      expect((await checkShareAccess(token, anon, KEY)).access).toBe("gone")
    } finally {
      await db.update(user).set({ banned: false }).where(eq(user.id, alice.id))
    }
    expect((await checkShareAccess(token, anon, KEY)).access).toBe("ok")
  })

  it("shows the CURRENT version: a later logo version is what the link serves", async () => {
    const batch = await makeBatch(alice.id, [{ status: "done" }])
    const itemId = batch.itemIds[0]!
    const link = await createShareLink(alice, publicLink(itemId))
    const token = tokenOf(link.url)
    const before = (await resolveShareToken(token))!.output!.id
    const files = await makeOutputFiles(alice.id, { seed: 99, sequence: 0 })
    await db
      .insert(outputVersions)
      .values({ itemId, kind: "logo", outputAssetId: files.output.id })
    const after = (await resolveShareToken(token))!.output!.id
    expect(after).toBe(files.output.id)
    expect(after).not.toBe(before)
    // a version file that is not an exported JPG is never served
    const png = await saveAsset({
      buffer: Buffer.from("not really a png"),
      kind: "master",
      mime: "image/png",
      ownerId: alice.id,
    })
    await db.insert(outputVersions).values({
      itemId,
      kind: "logo",
      outputAssetId: png.id,
      createdAt: new Date(Date.now() + 1000),
    })
    expect((await checkShareAccess(token, anon, KEY)).access).toBe("gone")
  })

  it("deleting the batch kills its links; deleting the image removes them (FK cascade)", async () => {
    const batch = await makeBatch(alice.id, [
      { status: "done" },
      { status: "done" },
    ])
    const a = await createShareLink(alice, publicLink(batch.itemIds[0]!))
    const b = await createShareLink(alice, publicLink(batch.itemIds[1]!))

    await deleteItems(alice, [batch.itemIds[1]!])
    expect(await resolveShareToken(tokenOf(b.url))).toBeNull()
    expect(
      await db.select().from(shareLinks).where(eq(shareLinks.id, b.id))
    ).toHaveLength(0)

    expect((await checkShareAccess(tokenOf(a.url), anon, KEY)).access).toBe(
      "ok"
    )
    await deleteBatch(alice, batch.batch.id)
    expect((await checkShareAccess(tokenOf(a.url), anon, KEY)).access).toBe(
      "gone"
    )
    const row = (await listShareLinks(alice)).items.find((l) => l.id === a.id)
    expect(row?.status).toBe("unavailable")
    expect(row?.outputAssetId).toBeNull()
  })

  it("password links: unlock cookie, wrong password, version bump on password change, rate limit", async () => {
    const link = await createShareLink(alice, {
      ...publicLink(aliceBatch.itemIds[0]!),
      mode: "password",
      password: "mat-khau-dung",
    })
    const token = tokenOf(link.url)
    const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`
    try {
      expect((await checkShareAccess(token, anon, KEY)).access).toBe("password")
      // a session alone does not open a password link
      expect(
        (
          await checkShareAccess(
            token,
            { signedIn: true, unlockCookie: null },
            KEY
          )
        ).access
      ).toBe("password")

      const [row] = await db
        .select({ passwordHash: shareLinks.passwordHash })
        .from(shareLinks)
        .where(eq(shareLinks.id, link.id))
      expect(row!.passwordHash).toMatch(/^scrypt\$/)
      expect(row!.passwordHash).not.toContain("mat-khau")

      expect(await unlockShareLink(token, "sai-mat-khau", ip, KEY)).toEqual({
        ok: false,
        reason: "wrong",
      })
      const ok = await unlockShareLink(token, "mat-khau-dung", ip, KEY)
      expect(ok.ok).toBe(true)
      const cookie = ok.ok ? ok.cookieValue : ""
      expect(
        (
          await checkShareAccess(
            token,
            { signedIn: false, unlockCookie: cookie },
            KEY
          )
        ).access
      ).toBe("ok")
      // a cookie of this link does not open another password link
      const other = await createShareLink(alice, {
        ...publicLink(aliceBatch.itemIds[1]!),
        mode: "password",
        password: "mat-khau-dung",
      })
      expect(
        (
          await checkShareAccess(
            tokenOf(other.url),
            { signedIn: false, unlockCookie: cookie },
            KEY
          )
        ).access
      ).toBe("password")

      // keeping the password (empty) keeps the cookie valid
      await updateShareLink(alice, {
        linkId: link.id,
        mode: "password",
        password: null,
        expiry: { kind: "keep" },
        allowDownload: false,
      })
      expect(
        (
          await checkShareAccess(
            token,
            { signedIn: false, unlockCookie: cookie },
            KEY
          )
        ).access
      ).toBe("ok")
      // a new password signs every visitor out
      await updateShareLink(alice, {
        linkId: link.id,
        mode: "password",
        password: "mat-khau-moi-1",
        expiry: { kind: "keep" },
        allowDownload: false,
      })
      expect(
        (
          await checkShareAccess(
            token,
            { signedIn: false, unlockCookie: cookie },
            KEY
          )
        ).access
      ).toBe("password")
      expect((await unlockShareLink(token, "mat-khau-dung", ip, KEY)).ok).toBe(
        false
      )
      // public -> password again: an old cookie stays invalid
      await updateShareLink(alice, {
        linkId: link.id,
        mode: "public",
        password: null,
        expiry: { kind: "keep" },
        allowDownload: false,
      })
      // switching back to password needs a password (the old hash was dropped)
      await expect(
        updateShareLink(alice, {
          linkId: link.id,
          mode: "password",
          password: null,
          expiry: { kind: "keep" },
          allowDownload: false,
        })
      ).rejects.toMatchObject({ code: "invalid_state" })
      await updateShareLink(alice, {
        linkId: link.id,
        mode: "password",
        password: "mat-khau-dung",
        expiry: { kind: "keep" },
        allowDownload: false,
      })
      expect(
        (
          await checkShareAccess(
            token,
            { signedIn: false, unlockCookie: cookie },
            KEY
          )
        ).access
      ).toBe("password")

      // rate limit: the per-IP budget counts every attempt, then even the right password is refused
      for (let i = 0; i < UNLOCK_MAX_PER_IP; i++)
        await unlockShareLink(token, `sai-${i}-xxxxxx`, `${ip}0`, KEY)
      const limited = await unlockShareLink(
        token,
        "mat-khau-dung",
        `${ip}0`,
        KEY
      )
      expect(limited).toMatchObject({ ok: false, reason: "limited" })
      // another address still has its own budget
      expect(
        (await unlockShareLink(token, "mat-khau-dung", "203.0.113.7", KEY)).ok
      ).toBe(true)

      // a public / dead link answers "gone" to the unlock form (no oracle)
      const pub = await createShareLink(
        alice,
        publicLink(aliceBatch.itemIds[1]!)
      )
      expect(
        await unlockShareLink(tokenOf(pub.url), "whatever", ip, KEY)
      ).toEqual({ ok: false, reason: "gone" })
      expect(
        await unlockShareLink("A".repeat(43), "whatever", ip, KEY)
      ).toEqual({ ok: false, reason: "gone" })

      // nothing secret in the activity log
      const logs = await db
        .select({ metadata: activityLog.metadata })
        .from(activityLog)
        .where(eq(activityLog.targetId, link.id))
      const text = JSON.stringify(logs)
      for (const secret of [
        token,
        "mat-khau-dung",
        "mat-khau-moi-1",
        "scrypt$",
      ])
        expect(text).not.toContain(secret)
      expect(logs.length).toBeGreaterThanOrEqual(5)
    } finally {
      await db
        .delete(verification)
        .where(sql`${verification.id} like 'quota:share-unlock%'`)
    }
  })

  it("caps unlock attempts per link from any address (spoofed X-Forwarded-For)", async () => {
    const link = await createShareLink(alice, {
      ...publicLink(aliceBatch.itemIds[1]!),
      mode: "password",
      password: "mat-khau-dung",
    })
    const token = tokenOf(link.url)
    try {
      for (let i = 0; i < UNLOCK_MAX_PER_LINK; i++)
        expect(
          await unlockShareLink(token, "sai-mat-khau", `192.0.2.${i}`, KEY)
        ).toEqual({ ok: false, reason: "wrong" })
      const res = await unlockShareLink(
        token,
        "mat-khau-dung",
        "192.0.2.250",
        KEY
      )
      expect(res).toMatchObject({ ok: false, reason: "limited" })
      expect(
        res.ok === false && "retryAfterSec" in res && res.retryAfterSec
      ).toBeGreaterThan(0)
      // the window passes: allowed again
      const later = new Date(Date.now() + UNLOCK_WINDOW_MS + 1000)
      expect(
        (
          await unlockShareLink(
            token,
            "mat-khau-dung",
            "192.0.2.250",
            KEY,
            later
          )
        ).ok
      ).toBe(true)
    } finally {
      await db
        .delete(verification)
        .where(sql`${verification.id} like 'quota:share-unlock%'`)
    }
  })

  it("a blocked address does not use up the link-wide budget (no faster lockout of real viewers)", async () => {
    const link = await createShareLink(alice, {
      ...publicLink(aliceBatch.itemIds[1]!),
      mode: "password",
      password: "mat-khau-dung",
    })
    const token = tokenOf(link.url)
    try {
      // one address burns its own 10 tries, then keeps hammering far past the link-wide cap
      for (let i = 0; i < UNLOCK_MAX_PER_IP; i++)
        await unlockShareLink(token, "sai-mat-khau", "198.51.100.7", KEY)
      for (let i = 0; i < UNLOCK_MAX_PER_LINK + 5; i++)
        expect(
          await unlockShareLink(token, "sai-mat-khau", "198.51.100.7", KEY)
        ).toMatchObject({ ok: false, reason: "limited" })
      // a real viewer from another address still gets in
      expect(
        (await unlockShareLink(token, "mat-khau-dung", "203.0.113.9", KEY)).ok
      ).toBe(true)
    } finally {
      await db
        .delete(verification)
        .where(sql`${verification.id} like 'quota:share-unlock%'`)
    }
  })

  it("counts views and caps links per image", async () => {
    const batch = await makeBatch(alice.id, [{ status: "done" }])
    const itemId = batch.itemIds[0]!
    const first = await createShareLink(alice, publicLink(itemId))
    await recordShareView(first.id)
    await recordShareView(first.id)
    const [row] = await db
      .select({ n: shareLinks.viewCount, at: shareLinks.lastViewedAt })
      .from(shareLinks)
      .where(eq(shareLinks.id, first.id))
    expect(row!.n).toBe(2)
    expect(row!.at).not.toBeNull()

    for (let i = 1; i < 20; i++)
      await createShareLink(alice, publicLink(itemId))
    await expect(
      createShareLink(alice, publicLink(itemId))
    ).rejects.toMatchObject({ code: "limit" })
    // revoking one frees a slot
    await revokeShareLink(alice, first.id)
    await expect(
      createShareLink(alice, publicLink(itemId))
    ).resolves.toBeTruthy()
    const ids = (
      await db
        .select({ id: shareLinks.id })
        .from(shareLinks)
        .where(eq(shareLinks.itemId, itemId))
    ).map((r) => r.id)
    await db.delete(shareLinks).where(inArray(shareLinks.id, ids))
    await db
      .delete(verification)
      .where(sql`${verification.id} like 'quota:share-create%'`)
  })
})
