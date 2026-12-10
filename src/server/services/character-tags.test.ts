// Character label catalog (DB): typed labels join the catalog with its spelling, rename / delete rewrite the
// characters, admin-only rename / delete. Unique names per run so the file can share the test database.
import { randomBytes, randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { db, withTx } from "@/server/db"
import {
  activityLog,
  assets,
  characterTags,
  characters,
  user,
} from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"

import {
  createCharacterTags,
  deleteCharacterTag,
  listCharacterTags,
  renameCharacterTag,
  type CharacterTagActor,
} from "./character-tags"
import { createCharacter } from "./characters"

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 6)
const adminId = `tag-adm-${tag}`
const staffId = `tag-stf-${tag}`
const actorOf = (id: string, role: "admin" | "staff"): CharacterTagActor => ({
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
      kind: "character",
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

describe.skipIf(!hasDb)("character tag catalog (DB)", () => {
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
      await db.delete(characters).where(inArray(characters.assetId, assetIds))
      await db.delete(assets).where(inArray(assets.id, assetIds))
    }
    const mine = (await listCharacterTags()).filter((x) => x.name.endsWith(tag))
    if (mine.length)
      await db.delete(characterTags).where(
        inArray(
          characterTags.id,
          mine.map((x) => x.id)
        )
      )
    await db
      .delete(activityLog)
      .where(inArray(activityLog.actorId, [adminId, staffId]))
    await db.delete(user).where(inArray(user.id, [adminId, staffId]))
  })

  it("adds labels once (case-insensitive); a character's typed label joins with the catalog spelling", async () => {
    const res = await withTx((tx) =>
      createCharacterTags(
        tx,
        [label("Nữ"), label("nữ"), label("Công sở")],
        staff
      )
    )
    expect(res.created).toBe(2)
    const again = await withTx((tx) =>
      createCharacterTags(tx, [label("NỮ")], staff)
    )
    expect(again.created).toBe(0)

    const photoId = await photo()
    const { id } = await withTx((tx) =>
      createCharacter(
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
      .select({ tags: characters.tags })
      .from(characters)
      .where(eq(characters.id, id))
    expect(row!.tags).toEqual([label("Nữ"), label("Tóc ngắn")])
    const list = await listCharacterTags()
    expect(list.find((x) => x.name === label("Tóc ngắn"))?.count).toBe(1)
    expect(list.find((x) => x.name === label("Nữ"))?.count).toBe(1)
    expect(list.find((x) => x.name === label("Công sở"))?.count).toBe(0)
  })

  it("rename / delete rewrite the characters; staff may not; no duplicate names", async () => {
    const list = await listCharacterTags()
    const nu = list.find((x) => x.name === label("Nữ"))!
    const short = list.find((x) => x.name === label("Tóc ngắn"))!
    await expect(
      withTx((tx) => renameCharacterTag(tx, { id: nu.id, name: "x" }, staff))
    ).rejects.toThrow()
    await expect(
      withTx((tx) =>
        renameCharacterTag(tx, { id: nu.id, name: label("tóc NGẮN") }, admin)
      )
    ).rejects.toThrow()

    await withTx((tx) =>
      renameCharacterTag(tx, { id: nu.id, name: label("Phụ nữ") }, admin)
    )
    await withTx((tx) => deleteCharacterTag(tx, short.id, admin))
    const [row] = await db
      .select({ tags: characters.tags })
      .from(characters)
      .where(eq(characters.name, `Lan ${tag}`))
    expect(row!.tags).toEqual([label("Phụ nữ")])
    const names = (await listCharacterTags()).map((x) => x.name)
    expect(names).toContain(label("Phụ nữ"))
    expect(names).not.toContain(label("Tóc ngắn"))
  })
})
