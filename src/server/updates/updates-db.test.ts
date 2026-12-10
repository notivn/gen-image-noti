// Update flow against the test DB: status snapshot, request gating (re-auth, stored target, one open request,
// updater heartbeat), and the updater's SQL store (claim, progress, drain, finish + activity log). One file so the
// "one open request" index is never raced by another test file.
import { randomUUID } from "node:crypto"

import { desc, eq, inArray } from "drizzle-orm"
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

vi.mock("server-only", () => ({}))

import { db, pool } from "@/server/db"
import {
  activityLog,
  appSettings,
  systemUpdateRequests,
  user,
} from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"
import { setSetting, settingDefault } from "@/server/settings/app-settings"

import { createPgStore } from "../../../scripts/updater-store"
import { acknowledgeDrain, readDrainFlag } from "./check"
import { getUpdateStatus, requestUpdate, UpdateServiceError } from "./service"

const hasDb = isTestDbReady()
const adminId = `u_upd_${randomUUID()}`
const admin = { id: adminId, email: `${adminId}@local.test`, role: "admin" }

async function setLatest(version: string | null) {
  const v = settingDefault("update_state")
  await setSetting(
    db,
    "update_state",
    version
      ? {
          ...v,
          latestVersion: version,
          latestTag: `v${version}`,
          url: "https://github.com/x/y",
          notes: "n",
          checkedAt: new Date().toISOString(),
        }
      : v,
    null,
    { log: false }
  )
}
async function heartbeat(at: Date | null) {
  if (!at) {
    await db.delete(appSettings).where(eq(appSettings.key, "updater_heartbeat"))
    return
  }
  const value = {
    at: at.toISOString(),
    version: "0.1.0",
    composeProject: "gen-image",
  }
  await db
    .insert(appSettings)
    .values({ key: "updater_heartbeat", value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value } })
}

describe.skipIf(!hasDb)("updates (DB)", () => {
  beforeAll(async () => {
    process.env.APP_BUILD_VERSION = "0.1.0"
    await db
      .insert(user)
      .values({ id: adminId, name: "upd", email: admin.email, role: "admin" })
  })
  beforeEach(async () => {
    await db.delete(systemUpdateRequests)
    await db
      .delete(appSettings)
      .where(inArray(appSettings.key, ["update_drain", "worker_drained"]))
  })
  afterAll(async () => {
    delete process.env.APP_BUILD_VERSION
    if (!hasDb) return
    await db.delete(systemUpdateRequests)
    await db
      .delete(appSettings)
      .where(
        inArray(appSettings.key, [
          "update_state",
          "updater_heartbeat",
          "update_drain",
          "worker_drained",
        ])
      )
    await db.delete(activityLog).where(eq(activityLog.actorId, adminId))
    await db.delete(user).where(eq(user.id, adminId))
  })

  it("status: staff is refused, admin sees latest + block reason", async () => {
    await expect(getUpdateStatus({ role: "staff" })).rejects.toBeInstanceOf(
      UpdateServiceError
    )
    await setLatest("0.2.0")
    await heartbeat(null)
    const s = await getUpdateStatus(admin)
    expect(s).toMatchObject({
      current: "0.1.0",
      hasUpdate: true,
      blockReason: "updater_offline",
    })
    expect(s.manualCommands).toEqual([
      "sudo gen-image update 0.2.0",
      "sudo gen-image update-status",
    ])
    await heartbeat(new Date())
    expect((await getUpdateStatus(admin)).blockReason).toBeNull()
  })

  it("request: only the stored target, re-auth first, one open request at a time", async () => {
    await setLatest("0.2.0")
    await heartbeat(new Date())
    const okVerify = async () => "ok" as const
    await expect(
      requestUpdate(admin, { targetVersion: "0.3.0" }, okVerify)
    ).rejects.toMatchObject({ code: "target_mismatch" })
    await expect(
      requestUpdate(
        admin,
        { targetVersion: "0.2.0" },
        async () => "bad_password"
      )
    ).rejects.toMatchObject({ code: "reauth_failed" })
    expect(await db.select().from(systemUpdateRequests)).toHaveLength(0)

    const r = await requestUpdate(admin, { targetVersion: "0.2.0" }, okVerify)
    expect(r).toMatchObject({ fromVersion: "0.1.0", targetVersion: "0.2.0" })
    await expect(
      requestUpdate(admin, { targetVersion: "0.2.0" }, okVerify)
    ).rejects.toMatchObject({ code: "busy" })
    const [log] = await db
      .select()
      .from(activityLog)
      .where(eq(activityLog.action, "system.update_requested"))
      .orderBy(desc(activityLog.createdAt))
      .limit(1)
    expect(log).toMatchObject({
      actorId: adminId,
      targetId: r.id,
      status: "success",
    })
    const s = await getUpdateStatus(admin)
    expect(s.active).toMatchObject({ id: r.id, status: "pending" })
    expect(s.blockReason).toBe("busy")
  })

  it("request: refused without update / for an offline updater", async () => {
    await setLatest("0.1.0")
    await heartbeat(new Date())
    await expect(
      requestUpdate(admin, { targetVersion: "0.1.0" }, async () => "ok")
    ).rejects.toMatchObject({ code: "no_update" })
    await setLatest("0.2.0")
    await heartbeat(new Date(Date.now() - 5 * 60_000))
    await expect(
      requestUpdate(admin, { targetVersion: "0.2.0" }, async () => "ok")
    ).rejects.toMatchObject({ code: "updater_offline" })
  })

  it("updater store: claim -> progress -> drain -> finish (activity log, drain cleared)", async () => {
    const store = createPgStore(pool())
    const [row] = await db
      .insert(systemUpdateRequests)
      .values({
        fromVersion: "0.1.0",
        targetVersion: "0.2.0",
        requestedBy: adminId,
      })
      .returning()
    const req = await store.claimNext()
    expect(req).toMatchObject({
      id: row!.id,
      targetVersion: "0.2.0",
      requestedBy: adminId,
    })
    expect(await store.claimNext()).toBeNull()

    await store.setDrain(req!.id, new Date())
    expect((await readDrainFlag())?.requestId).toBe(req!.id)
    await store.progress(req!.id, { step: "drain", message: "m", log: "l" })
    await acknowledgeDrain(req!.id)
    const snap = await store.readDrain()
    expect(snap.drained).toMatchObject({ requestId: req!.id })
    expect(typeof snap.busyItems).toBe("number")

    const s = await getUpdateStatus(admin)
    expect(s.active).toMatchObject({
      status: "running",
      step: "drain",
      log: "l",
    })

    expect(
      await store.finish(req!, {
        status: "succeeded",
        step: "healthcheck",
        message: "ok",
        log: "done",
        metadata: { from: "0.1.0", to: "0.2.0" },
      })
    ).toBe(true)
    expect(await readDrainFlag()).toBeNull()
    const [done] = await db
      .select()
      .from(systemUpdateRequests)
      .where(eq(systemUpdateRequests.id, row!.id))
    expect(done).toMatchObject({ status: "succeeded", step: "healthcheck" })
    const [log] = await db
      .select()
      .from(activityLog)
      .where(eq(activityLog.targetId, row!.id))
    expect(log).toMatchObject({
      action: "system.update_succeeded",
      actorEmail: admin.email,
      status: "success",
    })
    // finishing twice is refused (row no longer running)
    expect(
      await store.finish(req!, {
        status: "failed",
        step: null,
        message: "x",
        log: "",
        metadata: {},
      })
    ).toBe(false)
  })

  it("updater store: stale pending and orphaned running rows are failed", async () => {
    const store = createPgStore(pool())
    await db.insert(systemUpdateRequests).values({
      fromVersion: "0.1.0",
      targetVersion: "0.2.0",
      createdAt: new Date(Date.now() - 20 * 60_000),
    })
    expect(await store.claimNext()).toBeNull() // too old to start
    expect(await store.failStalePending(10, "huỷ")).toBe(1)
    await db.insert(systemUpdateRequests).values({
      fromVersion: "0.1.0",
      targetVersion: "0.2.0",
      status: "running",
      // in the past: started_at (Node clock) is compared with Postgres now(), and the two clocks drift by a few ms
      startedAt: new Date(Date.now() - 60_000),
    })
    expect(await store.failStaleRunning(0, "gián đoạn")).toBe(1)
    const rows = await db.select().from(systemUpdateRequests)
    expect(rows.every((r) => r.status === "failed")).toBe(true)
  })
})
