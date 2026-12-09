// Worker drain during an update (DB): no flag -> null; flag -> postponed, acknowledged only when nothing is in flight.
import { eq, inArray } from "drizzle-orm"
import { afterEach, describe, expect, it } from "vitest"

import { db } from "@/server/db"
import { appSettings } from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"
import { UPDATE_DRAIN_KEY, WORKER_DRAINED_KEY } from "@/server/updates/check"

import { checkDrain } from "./drain"

const hasDb = isTestDbReady()
const KEYS = [UPDATE_DRAIN_KEY, WORKER_DRAINED_KEY]

async function setDrain(requestId: string) {
  const value = { requestId, at: new Date().toISOString() }
  await db
    .insert(appSettings)
    .values({ key: UPDATE_DRAIN_KEY, value, updatedBy: null })
    .onConflictDoUpdate({ target: appSettings.key, set: { value } })
}

async function drainedAck(): Promise<unknown> {
  const [row] = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, WORKER_DRAINED_KEY))
  return row?.value ?? null
}

describe.skipIf(!hasDb)("checkDrain (DB)", () => {
  afterEach(async () => {
    await db.delete(appSettings).where(inArray(appSettings.key, KEYS))
  })

  it("không có cờ: trả null, không ghi xác nhận", async () => {
    await db.delete(appSettings).where(inArray(appSettings.key, KEYS))
    expect(await checkDrain({ inFlight: async () => 0 })).toBeNull()
    expect(await drainedAck()).toBeNull()
  })

  it("còn ảnh đang chạy: hoãn nhưng chưa xác nhận", async () => {
    await setDrain("req-1")
    expect(await checkDrain({ inFlight: async () => 2 })).toEqual({
      requestId: "req-1",
    })
    expect(await drainedAck()).toBeNull()
  })

  it("không còn ảnh đang chạy: xác nhận đúng request", async () => {
    await setDrain("req-2")
    await checkDrain({ inFlight: async () => 0 })
    expect(await drainedAck()).toMatchObject({ requestId: "req-2" })
  })
})
