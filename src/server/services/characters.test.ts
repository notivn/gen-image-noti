// Characters + logo presets (DB): ownership rules, delete-or-hide, single default preset, logo asset checks.
// Rows use unique ids so the file can share the test database with others.
import { randomBytes, randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { db, withTx } from "@/server/db"
import {
  activityLog,
  assets,
  characters,
  generationBatches,
  logoPresets,
  user,
} from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"

import {
  canEditCharacter,
  createCharacter,
  deleteCharacter,
  listCharacterItems,
  updateCharacter,
  type CharacterActor,
} from "./characters"
import {
  createLogoPreset,
  deleteLogoPreset,
  getLogoPreset,
  listLogoPresetItems,
  presetPlacement,
  setDefaultLogoPreset,
  updateLogoPreset,
} from "./logo-presets"

describe("canEditCharacter / presetPlacement", () => {
  it("admins edit everything, staff only what they added", () => {
    expect(
      canEditCharacter({ id: "a", role: "admin" }, { createdBy: "x" })
    ).toBe(true)
    expect(
      canEditCharacter({ id: "s", role: "staff" }, { createdBy: "s" })
    ).toBe(true)
    expect(
      canEditCharacter({ id: "s", role: "staff" }, { createdBy: "x" })
    ).toBe(false)
    expect(
      canEditCharacter({ id: "s", role: "staff" }, { createdBy: null })
    ).toBe(false)
  })
  it("placement: free center + nearest cell, padding capped at the logo-grid limit (0.4)", () => {
    expect(
      presetPlacement({
        x: 0.5,
        y: 0.212345,
        opacity: 0.5,
        scale: 0.7,
        padding: 0.5,
      })
    ).toEqual({
      row: 1,
      col: 3,
      x: 0.5,
      y: 0.2123,
      opacity: 0.5,
      scale: 0.7,
      padding: 0.4,
    })
  })
})

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 8)
const adminId = `kho-adm-${tag}`
const staffId = `kho-stf-${tag}`
const otherId = `kho-oth-${tag}`
const actorOf = (id: string, role: "admin" | "staff"): CharacterActor => ({
  id,
  role,
  activity: { id, email: `${id}@test.local`, role },
})
const admin = actorOf(adminId, "admin")
const staff = actorOf(staffId, "staff")
const other = actorOf(otherId, "staff")
const assetIds: string[] = []
const presetIds: string[] = []

async function fakeAsset(kind: "character" | "logo", ownerId: string) {
  const [row] = await db
    .insert(assets)
    .values({
      kind,
      storagePath: `test/${tag}/${randomUUID()}.png`,
      mime: "image/png",
      width: 200,
      height: 100,
      bytes: 10,
      sha256: randomBytes(32).toString("hex"),
      ownerId,
    })
    .returning({ id: assets.id })
  assetIds.push(row!.id)
  return row!.id
}

describe.skipIf(!hasDb)("characters + logo presets (DB)", () => {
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
    if (presetIds.length)
      await db.delete(logoPresets).where(inArray(logoPresets.id, presetIds))
    if (assetIds.length) {
      await db.delete(characters).where(inArray(characters.assetId, assetIds))
      await db.delete(logoPresets).where(inArray(logoPresets.assetId, assetIds))
      await db.delete(assets).where(inArray(assets.id, assetIds))
    }
    await db
      .delete(activityLog)
      .where(inArray(activityLog.actorId, [adminId, staffId, otherId]))
    await db.delete(user).where(inArray(user.id, [adminId, staffId, otherId]))
  })

  it("staff create from their own character upload only, once per asset", async () => {
    const mine = await fakeAsset("character", staffId)
    const theirs = await fakeAsset("character", otherId)
    const logo = await fakeAsset("logo", staffId)
    await expect(
      withTx((tx) =>
        createCharacter(tx, { assetIds: [theirs], name: "X", tags: [] }, staff)
      )
    ).rejects.toThrow()
    await expect(
      withTx((tx) =>
        createCharacter(tx, { assetIds: [logo], name: "X", tags: [] }, staff)
      )
    ).rejects.toThrow()
    const { id } = await withTx((tx) =>
      createCharacter(
        tx,
        { assetIds: [mine], name: "Chị Lan", tags: ["nữ", "30 tuổi"] },
        staff
      )
    )
    await expect(
      withTx((tx) =>
        createCharacter(
          tx,
          { assetIds: [mine], name: "Lần 2", tags: [] },
          staff
        )
      )
    ).rejects.toThrow()
    const list = await listCharacterItems()
    expect(list.find((c) => c.id === id)).toMatchObject({
      name: "Chị Lan",
      tags: ["nữ", "30 tuổi"],
      width: 200,
      createdBy: staffId,
    })
  })

  it("keeps several sample photos in order: cover first, reorder, remove, no sharing", async () => {
    const [p1, p2, p3, p4] = await Promise.all(
      [0, 1, 2, 3].map(() => fakeAsset("character", staffId))
    )
    const { id } = await withTx((tx) =>
      createCharacter(
        tx,
        { assetIds: [p1!, p2!, p3!], name: "Nhiều dáng", tags: [] },
        staff
      )
    )
    const item = async () =>
      (await listCharacterItems()).find((c) => c.id === id)!
    expect((await item()).assetId).toBe(p1)
    expect((await item()).images.map((i) => i.assetId)).toEqual([p1, p2, p3])

    // another character cannot take a photo that is already used
    await expect(
      withTx((tx) =>
        createCharacter(
          tx,
          { assetIds: [p4!, p2!], name: "Y", tags: [] },
          staff
        )
      )
    ).rejects.toThrow()

    // new order + p2 removed + p4 added: cover follows, removed photo soft-deleted
    const res = await withTx((tx) =>
      updateCharacter(
        tx,
        { id, name: "Nhiều dáng", tags: [], assetIds: [p3!, p1!, p4!] },
        staff
      )
    )
    expect(res.changed).toBe(true)
    expect((await item()).assetId).toBe(p3)
    expect((await item()).images.map((i) => i.assetId)).toEqual([p3, p1, p4])
    const [removed] = await db
      .select({ deletedAt: assets.deletedAt })
      .from(assets)
      .where(eq(assets.id, p2!))
    expect(removed?.deletedAt).not.toBeNull()

    // same list again -> no change; omitted list keeps the photos
    expect(
      await withTx((tx) =>
        updateCharacter(
          tx,
          { id, name: "Nhiều dáng", tags: [], assetIds: [p3!, p1!, p4!] },
          staff
        )
      )
    ).toEqual({ changed: false })
    await withTx((tx) =>
      updateCharacter(tx, { id, name: "Đổi tên", tags: [] }, staff)
    )
    expect((await item()).images).toHaveLength(3)

    // hard delete soft-deletes every photo
    await withTx((tx) => deleteCharacter(tx, id, staff))
    const rows = await db
      .select({ deletedAt: assets.deletedAt })
      .from(assets)
      .where(inArray(assets.id, [p1!, p3!, p4!]))
    expect(rows.every((r) => r.deletedAt !== null)).toBe(true)
  })

  it("only the creator or an admin edits; unused -> deleted (asset soft-deleted), used -> hidden", async () => {
    const a1 = await fakeAsset("character", staffId)
    const { id } = await withTx((tx) =>
      createCharacter(tx, { assetIds: [a1], name: "Anh Minh", tags: [] }, staff)
    )
    await expect(
      withTx((tx) => updateCharacter(tx, { id, name: "Hack", tags: [] }, other))
    ).rejects.toThrow("Bạn chỉ sửa hoặc xoá được nhân vật do mình thêm.")
    const res = await withTx((tx) =>
      updateCharacter(tx, { id, name: "Anh Minh 2", tags: ["nam"] }, admin)
    )
    expect(res.changed).toBe(true)

    // used by a batch -> hidden, row and asset kept
    await db
      .insert(generationBatches)
      .values({ mode: "compose", ownerId: staffId, count: 1, characterId: id })
    expect(await withTx((tx) => deleteCharacter(tx, id, staff))).toEqual({
      result: "hidden",
    })
    expect((await listCharacterItems()).map((c) => c.id)).not.toContain(id)
    const [kept] = await db
      .select()
      .from(characters)
      .where(eq(characters.id, id))
    expect(kept?.hidden).toBe(true)

    // unused -> deleted, its asset soft-deleted
    const a2 = await fakeAsset("character", staffId)
    const c2 = await withTx((tx) =>
      createCharacter(tx, { assetIds: [a2], name: "Bé Na", tags: [] }, staff)
    )
    expect(await withTx((tx) => deleteCharacter(tx, c2.id, staff))).toEqual({
      result: "deleted",
    })
    const [asset] = await db
      .select({ deletedAt: assets.deletedAt })
      .from(assets)
      .where(eq(assets.id, a2))
    expect(asset?.deletedAt).not.toBeNull()
  })

  it("logo presets: at most one default, set / unset default, update + delete", async () => {
    const logoA = await fakeAsset("logo", adminId)
    const logoB = await fakeAsset("logo", adminId)
    const base = { x: 0.9, y: 0.9, opacity: 0.9, scale: 0.8, padding: 0.1 }
    const a = await withTx((tx) =>
      createLogoPreset(
        tx,
        { ...base, name: `A ${tag}`, assetId: logoA, isDefault: true },
        admin.activity
      )
    )
    const b = await withTx((tx) =>
      createLogoPreset(
        tx,
        { ...base, name: `B ${tag}`, assetId: logoB, isDefault: true },
        admin.activity
      )
    )
    presetIds.push(a.id, b.id)
    expect((await getLogoPreset(a.id))?.isDefault).toBe(false)
    expect((await getLogoPreset(b.id))?.isDefault).toBe(true)
    const defaults = (await listLogoPresetItems()).filter((p) => p.isDefault)
    expect(defaults.map((p) => p.id)).toEqual([b.id])

    await withTx((tx) => setDefaultLogoPreset(tx, a.id, true, admin.activity))
    expect((await getLogoPreset(a.id))?.isDefault).toBe(true)
    expect((await getLogoPreset(b.id))?.isDefault).toBe(false)
    await withTx((tx) => setDefaultLogoPreset(tx, a.id, false, admin.activity))
    expect(
      (await listLogoPresetItems()).some(
        (p) => p.isDefault && presetIds.includes(p.id)
      )
    ).toBe(false)

    const upd = await withTx((tx) =>
      updateLogoPreset(
        tx,
        {
          ...base,
          id: b.id,
          name: `B ${tag}`,
          assetId: logoB,
          x: 0.5,
          y: 0.05,
          opacity: 0.35,
          isDefault: false,
        },
        admin.activity
      )
    )
    expect(upd.changed).toBe(true)
    expect(await getLogoPreset(b.id)).toMatchObject({
      row: 0,
      col: 3,
      x: 0.5,
      y: 0.05,
      opacity: 0.35,
      logoWidth: 200,
      logoHeight: 100,
    })
    const same = await withTx((tx) =>
      updateLogoPreset(
        tx,
        {
          ...base,
          id: b.id,
          name: `B ${tag}`,
          assetId: logoB,
          x: 0.5,
          y: 0.05,
          opacity: 0.35,
          isDefault: false,
        },
        admin.activity
      )
    )
    expect(same.changed).toBe(false)

    await withTx((tx) => deleteLogoPreset(tx, b.id, admin.activity))
    expect(await getLogoPreset(b.id)).toBeNull()
  })

  it("logo presets need a live logo asset (not a character photo)", async () => {
    const photo = await fakeAsset("character", adminId)
    await expect(
      withTx((tx) =>
        createLogoPreset(
          tx,
          {
            name: "Sai",
            assetId: photo,
            x: 0.1,
            y: 0.1,
            opacity: 1,
            scale: 0.8,
            padding: 0.1,
            isDefault: false,
          },
          admin.activity
        )
      )
    ).rejects.toThrow("File logo không còn hợp lệ. Tải lại logo.")
  })
})
