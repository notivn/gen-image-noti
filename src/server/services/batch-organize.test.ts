// Library organisation (DB): batch name, shared folders, tags, the list filters by folder / tag and the permissions
// (owner or admin for a batch, creator or admin for a folder).
import { randomUUID } from "node:crypto"
import { and, eq, inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { db, withTx } from "@/server/db"
import {
  activityLog,
  appSettings,
  batchFolders,
  batchTags,
  generationBatches,
} from "@/server/db/schema"
import {
  holdTestLock,
  isTestDbReady,
  TEAM_SETTING_TEST_LOCK,
} from "@/server/db/test-utils"
import { setSetting } from "@/server/settings/app-settings"
import { batchTagsSchema, updateBatchInfoSchema } from "@/lib/schemas/library"

import {
  createFolder,
  deleteFolder,
  listFolders,
  listTagSuggestions,
  renameFolder,
  updateBatchInfo,
} from "./batch-organize"
import { getBatchDetail, LibraryError, listBatchPage } from "./library"
import {
  makeBatch,
  makeUsers,
  removeUsers,
  type FixtureUser,
} from "./library-test-fixtures"

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 8)

let alice: FixtureUser
let bob: FixtureUser
let admin: FixtureUser
let aliceBatch = ""
let aliceBatch2 = ""
let bobBatch = ""

/** info input as the action would pass it (schema-validated) */
function info(
  batchId: string,
  v: { name?: string | null; folderId?: string | null; tags?: string[] }
) {
  return updateBatchInfoSchema.parse({
    batchId,
    name: v.name ?? null,
    folderId: v.folderId ?? null,
    tags: v.tags ?? [],
  })
}

async function codeOf(p: Promise<unknown>): Promise<string | null> {
  try {
    await p
    return null
  } catch (e) {
    return e instanceof LibraryError ? e.code : String(e)
  }
}

describe.skipIf(!hasDb)("batch organisation (DB)", () => {
  let releaseTeamLock: () => Promise<void> = async () => {}
  const userIds = () => [alice.id, bob.id, admin.id]

  beforeAll(async () => {
    releaseTeamLock = await holdTestLock(TEAM_SETTING_TEST_LOCK)
    ;[alice, bob, admin] = await makeUsers(`org-${tag}`, [
      "staff",
      "staff",
      "admin",
    ])
    await withTx((tx) =>
      setSetting(tx, "team_can_view", true, null, { log: false })
    )
    aliceBatch = (
      await makeBatch(alice!.id, [{ status: "done", files: false }])
    ).batch.id
    aliceBatch2 = (
      await makeBatch(alice!.id, [{ status: "failed", errorCode: "x" }])
    ).batch.id
    bobBatch = (await makeBatch(bob!.id, [{ status: "done", files: false }]))
      .batch.id
  })

  afterAll(async () => {
    if (!hasDb) return
    await db
      .delete(batchFolders)
      .where(inArray(batchFolders.createdBy, userIds()))
    await removeUsers(userIds())
    await db.delete(appSettings).where(eq(appSettings.key, "team_can_view"))
    await releaseTeamLock()
  })

  it("renames a batch, clearing the name goes back to the default title", async () => {
    const res = await updateBatchInfo(
      alice,
      info(aliceBatch, { name: "  Lô  Tết 2027 " })
    )
    expect(res).toEqual({ renamed: true, moved: false, retagged: false })
    expect((await getBatchDetail(alice, aliceBatch))?.name).toBe("Lô Tết 2027")
    // the search box finds the custom name
    const found = await listBatchPage(alice, {
      filters: { scope: "mine", q: "tết 2027" },
    })
    expect(found.items.map((b) => b.id)).toEqual([aliceBatch])

    const cleared = await updateBatchInfo(
      alice,
      info(aliceBatch, { name: "   " })
    )
    expect(cleared.renamed).toBe(true)
    expect((await getBatchDetail(alice, aliceBatch))?.name).toBeNull()
    // saving the same values again changes (and logs) nothing
    expect(await updateBatchInfo(alice, info(aliceBatch, {}))).toEqual({
      renamed: false,
      moved: false,
      retagged: false,
    })
    const logs = await db
      .select({ metadata: activityLog.metadata })
      .from(activityLog)
      .where(
        and(
          eq(activityLog.action, "batch.rename"),
          eq(activityLog.targetId, aliceBatch)
        )
      )
    expect(logs).toHaveLength(2)
  })

  it("only the owner or an admin may change a batch", async () => {
    // team_can_view on: Bob sees Alice's batch but may not change it
    expect(
      await codeOf(updateBatchInfo(bob, info(aliceBatch, { name: "Của Bob" })))
    ).toBe("forbidden")
    expect(
      await updateBatchInfo(admin, info(bobBatch, { name: "Admin đặt tên" }))
    ).toMatchObject({ renamed: true })
    expect((await getBatchDetail(bob, bobBatch))?.name).toBe("Admin đặt tên")
    // team_can_view off: the batch does not exist for Bob
    await withTx((tx) =>
      setSetting(tx, "team_can_view", false, null, { log: false })
    )
    try {
      expect(
        await codeOf(updateBatchInfo(bob, info(aliceBatch, { name: "x" })))
      ).toBe("not_found")
    } finally {
      await withTx((tx) =>
        setSetting(tx, "team_can_view", true, null, { log: false })
      )
    }
  })

  it("folders: anyone creates, names are unique case-insensitively, only creator / admin rename or delete", async () => {
    const folder = await createFolder(alice, `Khách A ${tag}`)
    expect(await codeOf(createFolder(bob, `khách a ${tag}`))).toBe(
      "folder_exists"
    )
    expect(await codeOf(renameFolder(bob, folder.id, `Của Bob ${tag}`))).toBe(
      "forbidden"
    )
    expect(await codeOf(deleteFolder(bob, folder.id))).toBe("forbidden")
    const bobFolder = await createFolder(bob, `Bob ${tag}`)
    expect(
      await codeOf(renameFolder(alice, bobFolder.id, `KHÁCH A ${tag}`))
    ).toBe("forbidden")
    expect(
      await codeOf(renameFolder(admin, bobFolder.id, `KHÁCH A ${tag}`))
    ).toBe("folder_exists")
    const renamed = await renameFolder(admin, folder.id, `Khách A1 ${tag}`)
    expect(renamed).toMatchObject({ name: `Khách A1 ${tag}`, changed: true })
    // a case-only rename of its own name is allowed
    expect(
      (await renameFolder(alice, folder.id, `khách a1 ${tag}`)).changed
    ).toBe(true)

    // Bob files his own batch into Alice's folder (folders are shared)
    expect(
      await updateBatchInfo(bob, info(bobBatch, { folderId: folder.id }))
    ).toMatchObject({ moved: true })
    await updateBatchInfo(alice, info(aliceBatch, { folderId: folder.id }))
    const list = await listFolders(alice, { scope: "all" })
    const mine = list.folders.find((f) => f.id === folder.id)
    expect(mine).toMatchObject({ batchCount: 2, canManage: true })
    expect(list.folders.find((f) => f.id === bobFolder.id)?.canManage).toBe(
      false
    )
    expect(
      (await listFolders(alice, { scope: "mine" })).folders.find(
        (f) => f.id === folder.id
      )?.batchCount
    ).toBe(1)
    expect(
      (await listFolders(admin, { scope: "all" })).folders.every(
        (f) => f.canManage
      )
    ).toBe(true)

    // unknown folder
    expect(
      await codeOf(
        updateBatchInfo(
          alice,
          info(aliceBatch, { folderId: "0193a4b2-7c00-7000-8000-00000000dead" })
        )
      )
    ).toBe("folder_not_found")

    // delete: the batches stay, unfiled
    expect(await deleteFolder(alice, folder.id)).toEqual({ unfiled: 2 })
    const [row] = await db
      .select({
        folderId: generationBatches.folderId,
        deletedAt: generationBatches.deletedAt,
      })
      .from(generationBatches)
      .where(eq(generationBatches.id, bobBatch))
    expect(row).toEqual({ folderId: null, deletedAt: null })
    expect(await codeOf(deleteFolder(admin, folder.id))).toBe(
      "folder_not_found"
    )
    const actions = await db
      .select({ action: activityLog.action })
      .from(activityLog)
      .where(eq(activityLog.targetId, folder.id))
    expect(actions.map((a) => a.action).sort()).toEqual([
      "batch_folder.create",
      "batch_folder.delete",
      "batch_folder.rename",
      "batch_folder.rename",
    ])
  })

  it("tags: normalized, de-duplicated case-insensitively, replaced as a whole, max 10", async () => {
    const res = await updateBatchInfo(
      alice,
      info(aliceBatch, { tags: [` Son  ${tag} `, `son ${tag}`, `Tết ${tag}`] })
    )
    expect(res.retagged).toBe(true)
    expect((await getBatchDetail(alice, aliceBatch))?.tags).toEqual([
      `Son ${tag}`,
      `Tết ${tag}`,
    ])
    // same set again: nothing changes
    expect(
      (
        await updateBatchInfo(
          alice,
          info(aliceBatch, { tags: [`Tết ${tag}`, `Son ${tag}`] })
        )
      ).retagged
    ).toBe(false)
    await updateBatchInfo(alice, info(aliceBatch2, { tags: [`son ${tag}`] }))
    await updateBatchInfo(bob, info(bobBatch, { tags: [`Bob ${tag}`] }))

    // the schema enforces the limits before the service runs
    const eleven = Array.from({ length: 11 }, (_, i) => `t${i}`)
    expect(batchTagsSchema.safeParse(eleven).success).toBe(false)
    // the database refuses a too-long tag even if a caller skipped the schema
    await expect(
      db.insert(batchTags).values({ batchId: aliceBatch, tag: "x".repeat(31) })
    ).rejects.toThrow()

    // suggestions: one spelling per tag, only from visible batches
    const sugg = await listTagSuggestions(alice)
    const ours = sugg.filter((s) => s.endsWith(tag))
    expect(ours.map((s) => s.toLowerCase()).sort()).toEqual(
      [`bob ${tag}`, `son ${tag}`, `tết ${tag}`].sort()
    )
    await withTx((tx) =>
      setSetting(tx, "team_can_view", false, null, { log: false })
    )
    try {
      const own = (await listTagSuggestions(alice)).filter((s) =>
        s.endsWith(tag)
      )
      expect(own.map((s) => s.toLowerCase()).sort()).toEqual(
        [`son ${tag}`, `tết ${tag}`].sort()
      )
    } finally {
      await withTx((tx) =>
        setSetting(tx, "team_can_view", true, null, { log: false })
      )
    }

    // clearing the tags
    await updateBatchInfo(alice, info(aliceBatch2, { tags: [] }))
    expect((await getBatchDetail(alice, aliceBatch2))?.tags).toEqual([])
  })

  it("the list filters by folder (or none) and by every selected tag", async () => {
    const folder = await createFolder(admin, `Chiến dịch ${tag}`)
    await updateBatchInfo(
      alice,
      info(aliceBatch, {
        name: `Lô lọc ${tag}`,
        folderId: folder.id,
        tags: [`Son ${tag}`, `Tết ${tag}`],
      })
    )
    await updateBatchInfo(alice, info(aliceBatch2, { tags: [`SON ${tag}`] }))
    const ids = async (filters: Parameters<typeof listBatchPage>[1]) =>
      (await listBatchPage(alice, { ...filters, limit: 100 })).items.map(
        (b) => b.id
      )

    expect(await ids({ filters: { scope: "all", folder: folder.id } })).toEqual(
      [aliceBatch]
    )
    const unfiled = await ids({ filters: { scope: "mine", folder: "none" } })
    expect(unfiled).toContain(aliceBatch2)
    expect(unfiled).not.toContain(aliceBatch)
    // case-insensitive, AND between tags
    expect(
      (await ids({ filters: { scope: "mine", tags: [`son ${tag}`] } })).sort()
    ).toEqual([aliceBatch, aliceBatch2].sort())
    expect(
      await ids({
        filters: { scope: "mine", tags: [`son ${tag}`, `TẾT ${tag}`] },
      })
    ).toEqual([aliceBatch])
    expect(
      await ids({ filters: { scope: "all", tags: [`nope ${tag}`] } })
    ).toEqual([])

    // the card carries name, folder and tags
    const [card] = (
      await listBatchPage(alice, {
        filters: { scope: "all", folder: folder.id },
      })
    ).items
    expect(card).toMatchObject({
      name: `Lô lọc ${tag}`,
      folderId: folder.id,
      folderName: `Chiến dịch ${tag}`,
      tags: [`Son ${tag}`, `Tết ${tag}`],
    })

    // keyset paging still works with a tag filter
    const first = await listBatchPage(alice, {
      filters: { scope: "mine", tags: [`son ${tag}`] },
      limit: 1,
    })
    expect(first.items).toHaveLength(1)
    expect(first.nextCursor).not.toBeNull()
    const second = await listBatchPage(alice, {
      filters: { scope: "mine", tags: [`son ${tag}`] },
      cursor: first.nextCursor,
      limit: 1,
    })
    expect(second.items).toHaveLength(1)
    expect(second.items[0]!.id).not.toBe(first.items[0]!.id)
    expect(second.nextCursor).toBeNull()

    // deleting the batch's folder keeps the batch, unfiled
    await deleteFolder(admin, folder.id)
    expect((await getBatchDetail(alice, aliceBatch))?.folderId).toBeNull()
    expect((await getBatchDetail(alice, aliceBatch))?.name).toBe(
      `Lô lọc ${tag}`
    )
  })
})
