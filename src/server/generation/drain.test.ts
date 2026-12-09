// Worker drain during an update: no flag -> null; flag -> postponed, acknowledged only when nothing is in flight.
// The drain flag store (src/server/updates/check.ts) is mocked: its keys are shared with updates-db.test.ts, which
// runs in parallel on the same test database.
import { beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({
  drain: null as { requestId: string; at: string } | null,
  acked: [] as string[],
}))

vi.mock("@/server/updates/check", () => ({
  readDrainFlag: async () => state.drain,
  acknowledgeDrain: async (requestId: string) => {
    state.acked.push(requestId)
  },
}))

const { checkDrain } = await import("./drain")

describe("checkDrain", () => {
  beforeEach(() => {
    state.drain = null
    state.acked = []
  })

  it("không có cờ: trả null, không ghi xác nhận", async () => {
    expect(await checkDrain({ inFlight: async () => 0 })).toBeNull()
    expect(state.acked).toEqual([])
  })

  it("còn ảnh đang chạy: hoãn nhưng chưa xác nhận", async () => {
    state.drain = { requestId: "req-1", at: new Date().toISOString() }
    expect(await checkDrain({ inFlight: async () => 2 })).toEqual({
      requestId: "req-1",
    })
    expect(state.acked).toEqual([])
  })

  it("không còn ảnh đang chạy: xác nhận đúng request", async () => {
    state.drain = { requestId: "req-2", at: new Date().toISOString() }
    await checkDrain({ inFlight: async () => 0 })
    expect(state.acked).toEqual(["req-2"])
  })

  it("acknowledge=false: chỉ đọc cờ", async () => {
    state.drain = { requestId: "req-3", at: new Date().toISOString() }
    await checkDrain({ acknowledge: false, inFlight: async () => 0 })
    expect(state.acked).toEqual([])
  })
})
