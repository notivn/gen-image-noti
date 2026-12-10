// Backgrounds of the Kho (DB): only `background` uploads of the actor, several angles with a cover, edit rights,
// delete-or-hide (a batch used it). Rows use unique ids so the file can share the test database with others.
import { randomBytes, randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { db, withTx } from "@/server/db"
import {
  activityLog,
  assets,
  backgrounds,
  generationBatches,
  user,
} from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"

import {
  createBackground,
  deleteBackground,
  listBackgroundItems,
  updateBackground,
  type BackgroundActor,
} from "./backgrounds"

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 8)
const adminId = `bg-adm-${tag}`
const staffId = `bg-stf-${tag}`
const otherId = `bg-oth-${tag}`
const actorOf = (id: string, role: "admin" | "staff"): BackgroundActor => ({
  id,
  role,
  activity: { id, email: `${id}@test.local`, role },
})
const admin = actorOf(adminId, "admin")
const staff = actorOf(staffId, "staff")
const other = actorOf(otherId, "staff")
const assetIds: string[] = []

async function fakeAsset(kind: "background" | "character", ownerId: string) {
  const [row] = await db
    .insert(assets)
    .values({
      kind,
      storagePath: `test/${tag}/${randomUUID()}.jpg`,
      mime: "image/jpeg",
      width: 300,
      height: 200,
      bytes: 10,
      sha256: randomBytes(32).toString("hex"),
      ownerId,
    })
    .returning({ id: assets.id })
  assetIds.push(row!.id)
  return row!.id
}

describe.skipIf(!hasDb)("backgrounds (DB)", () => {
  beforeAll(async () => {
    await db.insert(user).values(
      [admin, staff, other].map((a) => ({
        id: a.id,
        name: a.id,
        email: `${a.id}@test.local`,
        role: a.role,
      }))
    )
  })

  afterAll(async () => {
    if (!hasDb) return
    await db
      .delete(generationBatches)
      .where(inArray(generationBatches.ownerId, [adminId, staffId, otherId]))
    if (assetIds.length) {
      await db.delete(backgrounds).where(inArray(backgrounds.assetId, assetIds))
      await db.delete(assets).where(inArray(assets.id, assetIds))
    }
    await db
      .delete(activityLog)
      .where(inArray(activityLog.actorId, [adminId, staffId, otherId]))
    await db.delete(user).where(inArray(user.id, [adminId, staffId, otherId]))
  })

  it("created from the actor's own background uploads only; angles listed cover first", async () => {
    const person = await fakeAsset("character", staffId)
    await expect(
      withTx((tx) =>
        createBackground(
          tx,
          { assetIds: [person], name: "Sai loại", tags: [] },
          staff
        )
      )
    ).rejects.toThrow("Ảnh tải lên không còn hợp lệ. Chọn lại ảnh.")
    const theirs = await fakeAsset("background", otherId)
    await expect(
      withTx((tx) =>
        createBackground(
          tx,
          { assetIds: [theirs], name: "Của người khác", tags: [] },
          staff
        )
      )
    ).rejects.toThrow()

    const [a1, a2] = [
      await fakeAsset("background", staffId),
      await fakeAsset("background", staffId),
    ]
    const { id } = await withTx((tx) =>
      createBackground(
        tx,
        {
          assetIds: [a1!, a2!],
          name: `Phòng khách ${tag}`,
          tags: [`trong nhà ${tag}`],
        },
        staff
      )
    )
    const item = (await listBackgroundItems()).find((b) => b.id === id)
    expect(item?.assetId).toBe(a1)
    expect(item?.images.map((i) => i.assetId)).toEqual([a1, a2])
    expect(item?.tags).toEqual([`trong nhà ${tag}`])

    // new cover, one angle removed (soft-deleted)
    await withTx((tx) =>
      updateBackground(
        tx,
        { id, name: `Phòng khách ${tag}`, tags: [], assetIds: [a2!] },
        staff
      )
    )
    const after = (await listBackgroundItems()).find((b) => b.id === id)
    expect(after?.assetId).toBe(a2)
    expect(after?.images).toHaveLength(1)
    const [gone] = await db
      .select({ deletedAt: assets.deletedAt })
      .from(assets)
      .where(eq(assets.id, a1!))
    expect(gone?.deletedAt).not.toBeNull()
  })

  it("only the creator or an admin edits; unused -> deleted, used -> hidden", async () => {
    const a = await fakeAsset("background", staffId)
    const { id } = await withTx((tx) =>
      createBackground(
        tx,
        { assetIds: [a], name: "Quầy shop", tags: [] },
        staff
      )
    )
    await expect(
      withTx((tx) =>
        updateBackground(tx, { id, name: "Hack", tags: [] }, other)
      )
    ).rejects.toThrow("Bạn chỉ sửa hoặc xoá được ảnh nền do mình thêm.")
    expect(
      (
        await withTx((tx) =>
          updateBackground(tx, { id, name: "Quầy shop 2", tags: [] }, admin)
        )
      ).changed
    ).toBe(true)

    await db.insert(generationBatches).values({
      mode: "feedback",
      ownerId: staffId,
      count: 1,
      backgroundId: id,
    })
    expect(await withTx((tx) => deleteBackground(tx, id, staff))).toEqual({
      result: "hidden",
    })
    expect((await listBackgroundItems()).map((b) => b.id)).not.toContain(id)

    const b = await fakeAsset("background", staffId)
    const second = await withTx((tx) =>
      createBackground(tx, { assetIds: [b], name: "Bếp", tags: [] }, staff)
    )
    expect(
      await withTx((tx) => deleteBackground(tx, second.id, staff))
    ).toEqual({ result: "deleted" })
    const [asset] = await db
      .select({ deletedAt: assets.deletedAt })
      .from(assets)
      .where(eq(assets.id, b))
    expect(asset?.deletedAt).not.toBeNull()
  })
})
