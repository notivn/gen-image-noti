// Background label catalog (DB): typed labels join the catalog with its spelling, rename / delete rewrite the
// backgrounds, admin-only rename / delete. Unique names per run so the file can share the test database.
import { randomBytes, randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { db, withTx } from "@/server/db"
import {
  activityLog,
  assets,
  backgroundTags,
  backgrounds,
  user,
} from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"

import {
  createBackgroundTags,
  deleteBackgroundTag,
  listBackgroundTags,
  renameBackgroundTag,
  type BackgroundTagActor,
} from "./background-tags"
import { createBackground } from "./backgrounds"

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 6)
const adminId = `btag-adm-${tag}`
const staffId = `btag-stf-${tag}`
const actorOf = (id: string, role: "admin" | "staff"): BackgroundTagActor => ({
  id,
  role,
  activity: { id, email: `${id}@test.local`, role },
})
const admin = actorOf(adminId, "admin")
const staff = actorOf(staffId, "staff")
const label = (s: string) => `${s} ${tag}`
const assetIds: string[] = []

async function photo() {
  const [row] = await db
    .insert(assets)
    .values({
      kind: "background",
      storagePath: `test/${tag}/${randomUUID()}.png`,
      mime: "image/png",
      bytes: 10,
      sha256: randomBytes(32).toString("hex"),
      ownerId: staffId,
    })
    .returning({ id: assets.id })
  assetIds.push(row!.id)
  return row!.id
}

describe.skipIf(!hasDb)("background tag catalog (DB)", () => {
  beforeAll(async () => {
    await db.insert(user).values(
      [admin, staff].map((a) => ({
        id: a.id,
        name: a.id,
        email: `${a.id}@test.local`,
        role: a.role,
      }))
    )
  })

  afterAll(async () => {
    if (!hasDb) return
    if (assetIds.length) {
      await db.delete(backgrounds).where(inArray(backgrounds.assetId, assetIds))
      await db.delete(assets).where(inArray(assets.id, assetIds))
    }
    const mine = (await listBackgroundTags()).filter((x) =>
      x.name.endsWith(tag)
    )
    if (mine.length)
      await db.delete(backgroundTags).where(
        inArray(
          backgroundTags.id,
          mine.map((x) => x.id)
        )
      )
    await db
      .delete(activityLog)
      .where(inArray(activityLog.actorId, [adminId, staffId]))
    await db.delete(user).where(inArray(user.id, [adminId, staffId]))
  })

  it("adds labels once (case-insensitive); a background's typed label joins with the catalog spelling", async () => {
    const res = await withTx((tx) =>
      createBackgroundTags(
        tx,
        [label("Nữ"), label("nữ"), label("Công sở")],
        staff
      )
    )
    expect(res.created).toBe(2)
    const again = await withTx((tx) =>
      createBackgroundTags(tx, [label("NỮ")], staff)
    )
    expect(again.created).toBe(0)

    const photoId = await photo()
    const { id } = await withTx((tx) =>
      createBackground(
        tx,
        {
          assetIds: [photoId],
          name: `Lan ${tag}`,
          tags: [label("nữ"), label("Tóc ngắn")],
        },
        { ...staff }
      )
    )
    const [row] = await db
      .select({ tags: backgrounds.tags })
      .from(backgrounds)
      .where(eq(backgrounds.id, id))
    expect(row!.tags).toEqual([label("Nữ"), label("Tóc ngắn")])
    const list = await listBackgroundTags()
    expect(list.find((x) => x.name === label("Tóc ngắn"))?.count).toBe(1)
    expect(list.find((x) => x.name === label("Nữ"))?.count).toBe(1)
    expect(list.find((x) => x.name === label("Công sở"))?.count).toBe(0)
  })

  it("rename / delete rewrite the backgrounds; staff may not; no duplicate names", async () => {
    const list = await listBackgroundTags()
    const nu = list.find((x) => x.name === label("Nữ"))!
    const short = list.find((x) => x.name === label("Tóc ngắn"))!
    await expect(
      withTx((tx) => renameBackgroundTag(tx, { id: nu.id, name: "x" }, staff))
    ).rejects.toThrow()
    await expect(
      withTx((tx) =>
        renameBackgroundTag(tx, { id: nu.id, name: label("tóc NGẮN") }, admin)
      )
    ).rejects.toThrow()

    await withTx((tx) =>
      renameBackgroundTag(tx, { id: nu.id, name: label("Phụ nữ") }, admin)
    )
    await withTx((tx) => deleteBackgroundTag(tx, short.id, admin))
    const [row] = await db
      .select({ tags: backgrounds.tags })
      .from(backgrounds)
      .where(eq(backgrounds.name, `Lan ${tag}`))
    expect(row!.tags).toEqual([label("Phụ nữ")])
    const names = (await listBackgroundTags()).map((x) => x.name)
    expect(names).toContain(label("Phụ nữ"))
    expect(names).not.toContain(label("Tóc ngắn"))
  })
})
