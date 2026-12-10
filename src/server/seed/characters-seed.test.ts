// Starter characters: the shipped list is valid (6 entries, unique keys, every photo decodes) and the DB seed adds
// each character once with its tags and photos, never again (not even after an admin deleted it). The DB test uses
// its own keys / names / tags so it can share the test database with the real starter set.
import { randomUUID } from "node:crypto"
import { and, eq, inArray, sql } from "drizzle-orm"
import { afterAll, describe, expect, it } from "vitest"

import { db, withTx } from "@/server/db"
import {
  activityLog,
  assets,
  characterImages,
  characters,
  characterTags,
} from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"
import { sanitizeUpload } from "@/server/image/upload"
import { removeAssetFile } from "@/server/storage/media-store"
import { readSeedFile } from "@/server/storage/seed-files"

import { SEED_CHARACTERS, type SeedCharacter } from "./characters"
import { seedCharactersInTx } from "./characters-seed"

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 8)

describe("starter character list", () => {
  it("has 6 characters with unique keys, tags and readable photos", async () => {
    expect(SEED_CHARACTERS).toHaveLength(6)
    expect(new Set(SEED_CHARACTERS.map((c) => c.key)).size).toBe(6)
    for (const c of SEED_CHARACTERS) {
      expect(c.tags.length).toBeGreaterThan(0)
      expect(c.files.length).toBeGreaterThan(0)
      for (const f of c.files) {
        const clean = await sanitizeUpload(await readSeedFile("characters", f))
        expect(clean.width).toBeGreaterThan(500)
        expect(clean.height).toBeGreaterThan(500)
      }
    }
  })

  it("refuses names that could leave seed/", async () => {
    await expect(readSeedFile("characters", "../x.jpg")).rejects.toThrow()
    await expect(readSeedFile("..", "package.json")).rejects.toThrow()
  })
})

describe.skipIf(!hasDb)("starter characters seed (DB)", () => {
  const list: SeedCharacter[] = [
    {
      key: `test-seed-a-${tag}`,
      name: `Mẫu A ${tag}`,
      tags: [`nhan-a-${tag}`, `nhan-chung-${tag}`],
      files: ["dang-nam-1.jpg"],
    },
    {
      key: `test-seed-b-${tag}`,
      name: `Mẫu B ${tag}`,
      tags: [`nhan-chung-${tag}`],
      files: ["chan-dung-nu-1-toc-thang.jpg", "dang-nu-2-toc-xoan.jpg"],
    },
  ]
  const characterIds: string[] = []

  afterAll(async () => {
    if (!hasDb) return
    const imgs = characterIds.length
      ? await db
          .select({ assetId: characterImages.assetId })
          .from(characterImages)
          .where(inArray(characterImages.characterId, characterIds))
      : []
    const rows = await db
      .select()
      .from(assets)
      .where(sql`${assets.downloadName} like ${`%${tag}%`}`)
    const assetIds = [
      ...new Set([...imgs.map((i) => i.assetId), ...rows.map((r) => r.id)]),
    ]
    if (characterIds.length)
      await db.delete(characters).where(inArray(characters.id, characterIds))
    for (const r of rows) await removeAssetFile(r)
    if (assetIds.length)
      await db.delete(assets).where(inArray(assets.id, assetIds))
    await db
      .delete(activityLog)
      .where(sql`${activityLog.metadata}->>'seed' like ${`test-seed-%-${tag}`}`)
    await db
      .delete(characterTags)
      .where(sql`${characterTags.name} like ${`%-${tag}`}`)
  })

  it("adds each character once with tags, photos in order and a system activity row", async () => {
    expect(await withTx((tx) => seedCharactersInTx(tx, list))).toBe(2)
    expect(await withTx((tx) => seedCharactersInTx(tx, list))).toBe(0)

    const rows = await db
      .select()
      .from(characters)
      .where(
        inArray(
          characters.name,
          list.map((c) => c.name)
        )
      )
    expect(rows).toHaveLength(2)
    characterIds.push(...rows.map((r) => r.id))
    const a = rows.find((r) => r.name === list[0]!.name)!
    const b = rows.find((r) => r.name === list[1]!.name)!
    expect(a.tags).toEqual(list[0]!.tags)
    expect(b.createdBy).toBeNull()
    // first in the list = newest (shown first in the Kho)
    expect(a.createdAt.getTime()).toBeGreaterThan(b.createdAt.getTime())

    const photos = await db
      .select({
        assetId: characterImages.assetId,
        position: characterImages.position,
        kind: assets.kind,
        ownerId: assets.ownerId,
      })
      .from(characterImages)
      .innerJoin(assets, eq(assets.id, characterImages.assetId))
      .where(eq(characterImages.characterId, b.id))
      .orderBy(characterImages.position)
    expect(photos).toHaveLength(2)
    expect(photos[0]!.assetId).toBe(b.assetId)
    expect(photos.every((p) => p.kind === "character" && !p.ownerId)).toBe(true)

    const tags = await db
      .select({ name: characterTags.name })
      .from(characterTags)
      .where(sql`${characterTags.name} like ${`%-${tag}`}`)
    expect(tags.map((t) => t.name).sort()).toEqual(
      [`nhan-a-${tag}`, `nhan-chung-${tag}`].sort()
    )

    const log = await db
      .select({ role: activityLog.actorRole })
      .from(activityLog)
      .where(
        and(
          eq(activityLog.action, "character.create"),
          eq(activityLog.targetId, a.id)
        )
      )
    expect(log).toEqual([{ role: "system" }])
  })

  it("never adds a deleted starter character again", async () => {
    const a = characterIds[0]!
    await db.delete(characters).where(eq(characters.id, a))
    characterIds.splice(0, 1)
    expect(await withTx((tx) => seedCharactersInTx(tx, list))).toBe(0)
    const left = await db
      .select({ id: characters.id })
      .from(characters)
      .where(
        inArray(
          characters.name,
          list.map((c) => c.name)
        )
      )
    expect(left).toHaveLength(1)
  })
})
