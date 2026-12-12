// Batch status payload, access rules, zip entries and library deletes against the test database (real files on a
// temporary MEDIA_DIR).
import { rmSync } from "node:fs"
import { randomUUID } from "node:crypto"
import { eq, inArray, sql } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

vi.hoisted(() => {
  // env() is cached on first use: point MEDIA_DIR at a throwaway folder before anything reads it (created on write)
  const tmp = process.env.TMPDIR || process.env.TEMP || "/tmp"
  process.env.MEDIA_DIR = `${tmp}/gen-image-lib-${Date.now()}-${Math.random().toString(36).slice(2)}`
})

import { db, withTx } from "@/server/db"
import {
  appSettings,
  assets,
  generationBatches,
  generationItems,
} from "@/server/db/schema"
import {
  holdTestLock,
  isTestDbReady,
  TEAM_SETTING_TEST_LOCK,
} from "@/server/db/test-utils"
import { setSetting } from "@/server/settings/app-settings"

import {
  deleteBatch,
  deleteItems,
  getBatchDetail,
  getBatchStatus,
  getDownloadEntries,
  itemMessages,
  LibraryError,
  listBatchPage,
  slugify,
  uniqueNames,
  WAITING_ACCOUNT_CODE,
  zipFileName,
} from "./library"
import {
  makeBatch,
  makeUsers,
  removeUsers,
  type FixtureUser,
} from "./library-test-fixtures"

describe("pure helpers", () => {
  it("waiting for an account is neutral, failures get a reason", () => {
    expect(
      itemMessages({
        status: "queued",
        errorCode: WAITING_ACCOUNT_CODE,
        errorMessage: "Hết tài khoản",
      })
    ).toEqual({
      errorCode: WAITING_ACCOUNT_CODE,
      errorMessage: null,
      waitingReason: "Hết tài khoản",
    })
    // no detail from the worker: the UI shows its own copy, decided on the code
    expect(
      itemMessages({
        status: "queued",
        errorCode: WAITING_ACCOUNT_CODE,
        errorMessage: null,
      })
    ).toEqual({
      errorCode: WAITING_ACCOUNT_CODE,
      errorMessage: null,
      waitingReason: null,
    })
    const failed = itemMessages({
      status: "failed",
      errorCode: "no_image",
      errorMessage: null,
    })
    expect(failed.errorMessage).toBeTruthy()
    expect(failed.errorCode).toBe("no_image")
    expect(
      itemMessages({ status: "generating", errorCode: null, errorMessage: "x" })
    ).toEqual({
      errorCode: null,
      errorMessage: null,
      waitingReason: null,
    })
  })

  it("unique camera names inside a zip", () => {
    expect(
      uniqueNames(["IMG_1.jpg", "IMG_1.jpg", "img_1.JPG", "IMG_2.jpg"])
    ).toEqual(["IMG_1.jpg", "IMG_1_2.jpg", "img_1_3.JPG", "IMG_2.jpg"])
  })

  it("zip name: ascii slug of the template + local time", () => {
    expect(slugify("Feedback mỹ phẩm - Đà Lạt")).toBe("feedback-my-pham-da-lat")
    expect(
      zipFileName(
        "Feedback mỹ phẩm",
        new Date("2026-12-09T07:05:00Z"),
        "Asia/Ho_Chi_Minh"
      )
    ).toBe("feedback-my-pham-20261209-1405.zip")
    expect(zipFileName(null, new Date("2026-01-01T00:00:00Z"), "UTC")).toBe(
      "lo-anh-20260101-0000.zip"
    )
  })
})

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 8)
let alice: FixtureUser
let bob: FixtureUser
let admin: FixtureUser
let aliceBatch = ""
let aliceItems: string[] = []
let bobBatch = ""

describe.skipIf(!hasDb)("library detail (DB)", () => {
  // team_can_view is one global row: files that change it must not overlap
  let releaseTeamLock: () => Promise<void> = async () => {}
  beforeAll(async () => {
    releaseTeamLock = await holdTestLock(TEAM_SETTING_TEST_LOCK)
    ;[alice, bob, admin] = await makeUsers(tag, ["staff", "staff", "admin"])
    const a = await makeBatch(alice.id, [
      { status: "done" },
      { status: "done" },
      {
        status: "failed",
        errorCode: "content_policy",
        errorMessage: "Ảnh bị từ chối vì chính sách nội dung.",
      },
      {
        status: "queued",
        errorCode: WAITING_ACCOUNT_CODE,
        errorMessage: "Đang chờ tài khoản AI rảnh",
      },
    ])
    aliceBatch = a.batch.id
    aliceItems = a.itemIds
    const b = await makeBatch(bob.id, [{ status: "done" }])
    bobBatch = b.batch.id
  })

  afterAll(async () => {
    if (!hasDb) return
    await removeUsers([alice.id, bob.id, admin.id])
    await db.delete(appSettings).where(eq(appSettings.key, "team_can_view"))
    rmSync(process.env.MEDIA_DIR!, { recursive: true, force: true })
    await releaseTeamLock()
  })

  it("status payload: contract shape, waiting reason, no files for unfinished items", async () => {
    const s = await getBatchStatus(alice, aliceBatch)
    expect(s).toMatchObject({
      id: aliceBatch,
      status: "running",
      count: 4,
      doneCount: 2,
      failedCount: 1,
      finishedAt: null,
    })
    expect(s!.items.map((i) => i.idx)).toEqual([0, 1, 2, 3])
    const [d0, , failed, waiting] = s!.items
    expect(d0).toMatchObject({
      status: "done",
      width: 256,
      height: 256,
      errorMessage: null,
      waitingReason: null,
    })
    expect(d0!.thumbAssetId).toBeTruthy()
    expect(d0!.outputAssetId).toBeTruthy()
    expect(failed).toMatchObject({
      status: "failed",
      errorCode: "content_policy",
      errorMessage: "Ảnh bị từ chối vì chính sách nội dung.",
      outputAssetId: null,
    })
    expect(waiting).toMatchObject({
      status: "queued",
      errorCode: WAITING_ACCOUNT_CODE,
      errorMessage: null,
      waitingReason: "Đang chờ tài khoản AI rảnh",
    })
    expect(Object.keys(d0!).sort()).toEqual(
      [
        "aspect",
        "errorCode",
        "errorMessage",
        "height",
        "id",
        "idx",
        "outputAssetId",
        "provider",
        "status",
        "thumbAssetId",
        "waitingReason",
        "width",
      ].sort()
    )
  })

  it("access: team_can_view off hides other staff batches; admins see all; detail says who may manage", async () => {
    await withTx((tx) =>
      setSetting(tx, "team_can_view", false, null, { log: false })
    )
    expect(await getBatchStatus(bob, aliceBatch)).toBeNull()
    expect(await getBatchDetail(bob, aliceBatch)).toBeNull()
    expect(await getDownloadEntries(bob, aliceBatch, [])).toBeNull()
    expect(await getBatchStatus(admin, aliceBatch)).not.toBeNull()
    await withTx((tx) =>
      setSetting(tx, "team_can_view", true, null, { log: false })
    )
    expect(await getBatchStatus(bob, aliceBatch)).not.toBeNull()
    expect((await getBatchDetail(bob, aliceBatch))!.canManage).toBe(false)
    expect((await getBatchDetail(alice, aliceBatch))!.canManage).toBe(true)
    expect((await getBatchDetail(admin, aliceBatch))!.canManage).toBe(true)
  })

  it("list page: filters by status group, scope and search; keyset cursor", async () => {
    const mine = await listBatchPage(alice, { filters: { scope: "mine" } })
    expect(mine.items.map((b) => b.id)).toEqual([aliceBatch])
    const all = await listBatchPage(admin, {
      filters: { scope: "all" },
      limit: 1,
    })
    expect(all.items).toHaveLength(1)
    expect(all.nextCursor).toBeTruthy()
    const next = await listBatchPage(admin, {
      filters: { scope: "all" },
      limit: 1,
      cursor: all.nextCursor,
    })
    expect(next.items[0]?.id).not.toBe(all.items[0]?.id)
    const running = await listBatchPage(admin, {
      filters: { scope: "all", status: "running" },
      limit: 100,
    })
    expect(running.items.map((b) => b.id)).toContain(aliceBatch)
    expect(running.items.map((b) => b.id)).not.toContain(bobBatch)
    const [note] = await db
      .select({ n: generationBatches.userNote })
      .from(generationBatches)
      .where(eq(generationBatches.id, bobBatch))
    const found = await listBatchPage(admin, {
      filters: { scope: "all", q: note!.n! },
    })
    expect(found.items.map((b) => b.id)).toEqual([bobBatch])
    // card facts: note for the subtitle, first failure with its code (refused = edit, not retry)
    const aliceCard = running.items.find((b) => b.id === aliceBatch)!
    expect(aliceCard.note).toMatch(/^fixture-/)
    expect(aliceCard.failure).toEqual({
      errorCode: "content_policy",
      message: "Ảnh bị từ chối vì chính sách nội dung.",
      editToRetry: true,
    })
    expect(found.items[0]!.failure).toBeNull()
    const detail = await getBatchDetail(alice, aliceBatch)
    expect(detail!.failure?.editToRetry).toBe(true)
    expect(detail!.items[2]).toMatchObject({ errorCode: "content_policy" })
    expect(detail!.items[0]).toHaveProperty("promptFinal")
  })

  it("zip entries: only finished output JPGs, named like a camera, never the master", async () => {
    const res = await getDownloadEntries(alice, aliceBatch, [])
    expect(res!.zipName).toMatch(/^lo-anh-\d{8}-\d{4}\.zip$/)
    expect(res!.entries).toHaveLength(2)
    const ids = res!.entries.map((e) => e.assetId)
    const kinds = await db
      .select({ kind: assets.kind, mime: assets.mime })
      .from(assets)
      .where(inArray(assets.id, ids))
    expect(
      kinds.every((k) => k.kind === "output" && k.mime === "image/jpeg")
    ).toBe(true)
    for (const e of res!.entries)
      expect(e.name).toMatch(/^IMG_\d{8}_\d{6}(_\d+)?\.jpg$/)
    expect(new Set(res!.entries.map((e) => e.name)).size).toBe(2)
    // a subset; a failed item contributes nothing
    const one = await getDownloadEntries(alice, aliceBatch, [
      aliceItems[1]!,
      aliceItems[2]!,
    ])
    expect(one!.entries.map((e) => e.itemId)).toEqual([aliceItems[1]])
    // an item of another batch is ignored
    const other = await getDownloadEntries(alice, aliceBatch, [randomUUID()])
    expect(other!.entries).toHaveLength(0)
  })

  it("delete items: only owner/admin, only finished items; counters shrink", async () => {
    await withTx((tx) =>
      setSetting(tx, "team_can_view", true, null, { log: false })
    )
    await expect(deleteItems(bob, [aliceItems[0]!])).rejects.toBeInstanceOf(
      LibraryError
    )
    await expect(deleteItems(alice, [aliceItems[3]!])).rejects.toMatchObject({
      code: "invalid_state",
    })
    const [item] = await db
      .select({ out: generationItems.outputAssetId })
      .from(generationItems)
      .where(eq(generationItems.id, aliceItems[0]!))
    const res = await deleteItems(alice, [aliceItems[0]!, aliceItems[2]!])
    expect(res).toMatchObject({ deleted: 2, deletedBatchIds: [] })
    const [b] = await db
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.id, aliceBatch))
    expect(b).toMatchObject({ count: 2, doneCount: 1, failedCount: 0 })
    const [asset] = await db
      .select()
      .from(assets)
      .where(eq(assets.id, item!.out!))
    expect(asset!.deletedAt).not.toBeNull()
  })

  it("delete items: the batch status is recomputed (partial -> done once the failed image is gone)", async () => {
    const b = await makeBatch(alice.id, [
      { status: "done", files: false },
      { status: "failed", errorCode: "no_image" },
    ])
    expect(b.batch.status).toBe("partial")
    await deleteItems(alice, [b.itemIds[1]!])
    const [row] = await db
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.id, b.batch.id))
    expect(row).toMatchObject({
      status: "done",
      count: 1,
      doneCount: 1,
      failedCount: 0,
    })
  })

  it("keyset cursor keeps microseconds: two batches in the same millisecond are both listed", async () => {
    const note = `cursor-${tag}`
    const early = await makeBatch(
      alice.id,
      [{ status: "done", files: false }],
      {
        userNote: note,
      }
    )
    const late = await makeBatch(alice.id, [{ status: "done", files: false }], {
      userNote: note,
    })
    // same millisecond, different microseconds
    await db
      .update(generationBatches)
      .set({ createdAt: sql`'2020-01-01T00:00:00.123456Z'::timestamptz` })
      .where(eq(generationBatches.id, early.batch.id))
    await db
      .update(generationBatches)
      .set({ createdAt: sql`'2020-01-01T00:00:00.123789Z'::timestamptz` })
      .where(eq(generationBatches.id, late.batch.id))
    const first = await listBatchPage(admin, {
      filters: { scope: "all", q: note },
      limit: 1,
    })
    expect(first.items.map((b) => b.id)).toEqual([late.batch.id])
    expect(first.nextCursor).toContain("2020-01-01T00:00:00.123789Z")
    const second = await listBatchPage(admin, {
      filters: { scope: "all", q: note },
      limit: 1,
      cursor: first.nextCursor,
    })
    expect(second.items.map((b) => b.id)).toEqual([early.batch.id])
    expect(second.nextCursor).toBeNull()
    // a malformed cursor is ignored (first page again)
    const bad = await listBatchPage(admin, {
      filters: { scope: "all", q: note },
      limit: 1,
      cursor: "not-a-date|" + early.batch.id,
    })
    expect(bad.items.map((b) => b.id)).toEqual([late.batch.id])
  })

  it("delete batch: soft delete + generated files soft deleted; gone from every read", async () => {
    await expect(deleteBatch(bob, aliceBatch)).rejects.toMatchObject({
      code: "forbidden",
    })
    await deleteBatch(admin, bobBatch)
    expect(await getBatchStatus(bob, bobBatch)).toBeNull()
    expect(
      (await listBatchPage(bob, { filters: { scope: "mine" } })).items
    ).toHaveLength(0)
    const [b] = await db
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.id, bobBatch))
    expect(b!.deletedAt).not.toBeNull()
  })
})
