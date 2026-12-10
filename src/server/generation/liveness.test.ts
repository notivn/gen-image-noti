import { describe, expect, it } from "vitest"

import {
  HEARTBEAT_MS,
  HEARTBEAT_STALE_MS,
  isAbandoned,
  STALE_AFTER_MS,
} from "./liveness"

const now = new Date("2026-12-10T10:00:00Z")
const ago = (ms: number) => new Date(now.getTime() - ms)

describe("isAbandoned", () => {
  it("a fresh heartbeat keeps a long-running item alive until the hard cap", () => {
    expect(
      isAbandoned({ startedAt: ago(8 * 60_000), heartbeatAt: ago(10_000) }, now)
    ).toBe(false)
    expect(
      isAbandoned(
        { startedAt: ago(STALE_AFTER_MS), heartbeatAt: ago(10_000) },
        now
      )
    ).toBe(true)
  })

  it("a stopped heartbeat means the worker is gone", () => {
    expect(
      isAbandoned(
        { startedAt: ago(3 * 60_000), heartbeatAt: ago(HEARTBEAT_STALE_MS) },
        now
      )
    ).toBe(true)
    expect(
      isAbandoned(
        {
          startedAt: ago(3 * 60_000),
          heartbeatAt: ago(HEARTBEAT_STALE_MS - 1),
        },
        now
      )
    ).toBe(false)
  })

  it("items claimed before heartbeats existed fall back to the hard cap", () => {
    expect(
      isAbandoned({ startedAt: ago(5 * 60_000), heartbeatAt: null }, now)
    ).toBe(false)
    expect(
      isAbandoned(
        { startedAt: ago(STALE_AFTER_MS + 1), heartbeatAt: null },
        now
      )
    ).toBe(true)
  })

  it("tolerates several missed beats", () => {
    expect(HEARTBEAT_STALE_MS / HEARTBEAT_MS).toBeGreaterThanOrEqual(4)
  })
})
