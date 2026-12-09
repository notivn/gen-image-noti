// Library visibility: admins see every batch; staff see their own, plus everyone's when team_can_view is on.
import { randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { db, withTx } from "@/server/db"
import {
  appSettings,
  generationBatches,
  generationItems,
  user,
} from "@/server/db/schema"
import {
  holdTestLock,
  isTestDbReady,
  TEAM_SETTING_TEST_LOCK,
} from "@/server/db/test-utils"
import { setSetting } from "@/server/settings/app-settings"

import {
  batchVisibility,
  getBatchDetail,
  listBatches,
  overviewStats,
} from "./library"

describe("batchVisibility", () => {
  it("no restriction for admins or when the team may view", () => {
    expect(batchVisibility({ id: "a", role: "admin" }, false)).toBeUndefined()
    expect(batchVisibility({ id: "s", role: "staff" }, true)).toBeUndefined()
  })
  it("staff only see their own batches when the team may not view", () => {
    expect(batchVisibility({ id: "s", role: "staff" }, false)).toBeDefined()
  })
})

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 8)
const alice = { id: `lib-a-${tag}`, role: "staff" as const }
const bob = { id: `lib-b-${tag}`, role: "staff" as const }
const admin = { id: `lib-adm-${tag}`, role: "admin" as const }
let aliceBatch = ""
let bobBatch = ""

describe.skipIf(!hasDb)("library read models (DB)", () => {
  // team_can_view is one global row: files that change it must not overlap
  let releaseTeamLock: () => Promise<void> = async () => {}
  beforeAll(async () => {
    releaseTeamLock = await holdTestLock(TEAM_SETTING_TEST_LOCK)
    await db.insert(user).values(
      [alice, bob, admin].map((u) => ({
        id: u.id,
        name: u.id,
        email: `${u.id}@test.local`,
        role: u.role,
      }))
    )
    const rows = await db
      .insert(generationBatches)
      .values([
        { mode: "feedback", ownerId: alice.id, count: 2 },
        { mode: "compose", ownerId: bob.id, count: 1 },
      ])
      .returning({ id: generationBatches.id })
    aliceBatch = rows[0]!.id
    bobBatch = rows[1]!.id
    await db.insert(generationItems).values([
      { batchId: aliceBatch, idx: 0, variation: "a" },
      { batchId: aliceBatch, idx: 1, variation: "b" },
      { batchId: bobBatch, idx: 0, variation: "c" },
    ])
  })

  afterAll(async () => {
    if (!hasDb) return
    await db
      .delete(generationBatches)
      .where(inArray(generationBatches.id, [aliceBatch, bobBatch]))
    await db.delete(user).where(inArray(user.id, [alice.id, bob.id, admin.id]))
    await db.delete(appSettings).where(eq(appSettings.key, "team_can_view"))
    await releaseTeamLock()
  })

  it("team_can_view off: staff see only their own batch, admins see both", async () => {
    await withTx((tx) =>
      setSetting(tx, "team_can_view", false, null, { log: false })
    )
    const mine = (await listBatches(alice, { limit: 100 })).map((b) => b.id)
    expect(mine).toContain(aliceBatch)
    expect(mine).not.toContain(bobBatch)
    expect(await getBatchDetail(alice, bobBatch)).toBeNull()
    const all = (await listBatches(admin, { limit: 100 })).map((b) => b.id)
    expect(all).toEqual(expect.arrayContaining([aliceBatch, bobBatch]))
  })

  it("team_can_view on: staff see the team's batches", async () => {
    await withTx((tx) =>
      setSetting(tx, "team_can_view", true, null, { log: false })
    )
    const detail = await getBatchDetail(alice, bobBatch)
    expect(detail?.items).toHaveLength(1)
    expect(detail?.mode).toBe("compose")
  })

  it("overview counts today's batches; AI accounts only for admins", async () => {
    const staff = await overviewStats(alice)
    expect(staff.batchesToday).toBeGreaterThanOrEqual(2)
    expect(staff.activeAiAccounts).toBeNull()
    expect((await overviewStats(admin)).activeAiAccounts).toBeTypeOf("number")
  })
})
