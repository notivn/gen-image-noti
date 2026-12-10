// Bulk delete of batches (/library selection) against the test database: all-or-nothing in one transaction, the
// same permission rule as the single delete, running batches cancelled first, one activity entry per batch.
import { randomUUID } from "node:crypto"
import { and, eq, inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { db, withTx } from "@/server/db"
import {
  activityLog,
  appSettings,
  generationBatches,
  generationItems,
} from "@/server/db/schema"
import {
  holdTestLock,
  isTestDbReady,
  TEAM_SETTING_TEST_LOCK,
} from "@/server/db/test-utils"
import { setSetting } from "@/server/settings/app-settings"
import { library as t } from "@/lib/i18n/vi/library"

import { deleteBatches, LibraryError } from "./library"
import {
  makeBatch,
  makeUsers,
  removeUsers,
  type FixtureUser,
} from "./library-test-fixtures"

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 8)

async function deletedAtOf(ids: string[]) {
  const rows = await db
    .select({
      id: generationBatches.id,
      deletedAt: generationBatches.deletedAt,
    })
    .from(generationBatches)
    .where(inArray(generationBatches.id, ids))
  return new Map(rows.map((r) => [r.id, r.deletedAt]))
}

async function teamCanView(on: boolean) {
  await withTx((tx) =>
    setSetting(tx, "team_can_view", on, null, { log: false })
  )
}

describe.skipIf(!hasDb)("bulk delete of batches (DB)", () => {
  // team_can_view is one global row: files that change it must not overlap
  let releaseTeamLock: () => Promise<void> = async () => {}
  let alice: FixtureUser
  let bob: FixtureUser
  let admin: FixtureUser

  beforeAll(async () => {
    releaseTeamLock = await holdTestLock(TEAM_SETTING_TEST_LOCK)
    ;[alice, bob, admin] = await makeUsers(`bulk-${tag}`, [
      "staff",
      "staff",
      "admin",
    ])
  })

  afterAll(async () => {
    if (!hasDb) return
    await removeUsers([alice.id, bob.id, admin.id])
    await db.delete(appSettings).where(eq(appSettings.key, "team_can_view"))
    await releaseTeamLock()
  })

  it("deletes several batches with one activity entry each", async () => {
    const a1 = await makeBatch(alice.id, [
      { status: "done", files: false },
      { status: "done", files: false },
    ])
    const a2 = await makeBatch(alice.id, [
      { status: "done", files: false },
      { status: "failed", errorCode: "timeout" },
    ])
    const ids = [a1.batch.id, a2.batch.id]
    // duplicates are ignored
    const res = await deleteBatches(alice, [...ids, a1.batch.id])
    expect(res).toEqual({ deleted: 2, cancelled: 0, deletedImages: 3 })
    const after = await deletedAtOf(ids)
    for (const id of ids) expect(after.get(id)).not.toBeNull()
    const logs = await db
      .select({ targetId: activityLog.targetId })
      .from(activityLog)
      .where(
        and(
          eq(activityLog.action, "batch.delete"),
          inArray(activityLog.targetId, ids)
        )
      )
    expect(logs.map((l) => l.targetId).sort()).toEqual([...ids].sort())
  })

  it("refuses everything when one batch is someone else's (nothing deleted)", async () => {
    const own = await makeBatch(bob.id, [{ status: "done", files: false }])
    const other = await makeBatch(alice.id, [{ status: "done", files: false }])
    const ids = [own.batch.id, other.batch.id]

    // team may view: alice's batch is visible to bob but not his to manage
    await teamCanView(true)
    const forbidden = await deleteBatches(bob, ids).catch((e: unknown) => e)
    expect(forbidden).toBeInstanceOf(LibraryError)
    expect(forbidden).toMatchObject({
      code: "forbidden",
      message: t.errors.bulkNotManageable,
    })

    // team may not view: the other batch does not exist for bob
    await teamCanView(false)
    await expect(deleteBatches(bob, ids)).rejects.toMatchObject({
      code: "not_found",
      message: t.errors.bulkNotFound,
    })

    const after = await deletedAtOf(ids)
    expect(after.get(own.batch.id)).toBeNull()
    expect(after.get(other.batch.id)).toBeNull()

    // an admin may delete both
    const res = await deleteBatches(admin, ids)
    expect(res.deleted).toBe(2)
    const gone = await deletedAtOf(ids)
    for (const id of ids) expect(gone.get(id)).not.toBeNull()
  })

  it("an already deleted batch in the selection rolls the whole delete back", async () => {
    const keep = await makeBatch(alice.id, [{ status: "done", files: false }])
    const gone = await makeBatch(alice.id, [{ status: "done", files: false }])
    await deleteBatches(alice, [gone.batch.id])
    await expect(
      deleteBatches(alice, [keep.batch.id, gone.batch.id])
    ).rejects.toMatchObject({ code: "not_found" })
    expect((await deletedAtOf([keep.batch.id])).get(keep.batch.id)).toBeNull()
  })

  it("cancels a running batch before deleting it", async () => {
    const running = await makeBatch(alice.id, [
      { status: "done", files: false },
      { status: "queued" },
      { status: "queued" },
    ])
    expect(running.batch.status).toBe("running")
    const done = await makeBatch(alice.id, [{ status: "done", files: false }])
    const res = await deleteBatches(alice, [running.batch.id, done.batch.id])
    expect(res).toEqual({ deleted: 2, cancelled: 1, deletedImages: 2 })

    const [batch] = await db
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.id, running.batch.id))
    expect(batch!.deletedAt).not.toBeNull()
    expect(batch!.cancelRequestedAt).not.toBeNull()
    const items = await db
      .select({ status: generationItems.status })
      .from(generationItems)
      .where(eq(generationItems.batchId, running.batch.id))
    expect(items.map((i) => i.status).sort()).toEqual([
      "cancelled",
      "cancelled",
      "done",
    ])
    const actions = await db
      .select({ action: activityLog.action })
      .from(activityLog)
      .where(eq(activityLog.targetId, running.batch.id))
    expect(actions.map((a) => a.action).sort()).toEqual([
      "batch.cancel",
      "batch.delete",
    ])
  })

  it("nothing to do for an empty list", async () => {
    expect(await deleteBatches(alice, [])).toEqual({
      deleted: 0,
      cancelled: 0,
      deletedImages: 0,
    })
  })
})
