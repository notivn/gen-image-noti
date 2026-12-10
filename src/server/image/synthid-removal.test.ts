// SynthID step orchestration with a mocked gateway client: fake mode, time budget, one gateway call at a time,
// waiting for an idle gateway after a failed call, and fail-open (original buffer) on every failure.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const gw = vi.hoisted(() => ({
  fake: false,
  remove: vi.fn(),
  busy: vi.fn(async () => false),
}))

vi.mock("@/server/env", () => ({ isGatewayFake: () => gw.fake }))
vi.mock("@/server/gateways/raiw", () => ({
  removeInvisibleWatermark: gw.remove,
  isRaiwBusy: gw.busy,
}))

import { MIN_RUN_MS, removeSynthId } from "./synthid-removal"

const ORIGINAL = Buffer.from("original-master")
const CLEANED = Buffer.from("cleaned-master")

beforeEach(() => {
  gw.fake = false
  gw.remove.mockReset()
  gw.busy.mockReset()
  gw.busy.mockResolvedValue(false)
})
afterEach(() => vi.useRealTimers())

describe("removeSynthId", () => {
  it("returns the gateway image when it succeeds", async () => {
    gw.remove.mockResolvedValue({ ok: true, buffer: CLEANED })
    const out = await removeSynthId(ORIGINAL)
    expect(out.removed).toBe(true)
    expect(out.buffer).toBe(CLEANED)
  })

  it("keeps the original on any gateway failure", async () => {
    gw.remove.mockResolvedValue({ ok: false, reason: "HTTP 503 no GPU" })
    const out = await removeSynthId(ORIGINAL)
    expect(out).toMatchObject({ removed: false, reason: "HTTP 503 no GPU" })
    expect(out.buffer).toBe(ORIGINAL)
  })

  it("never calls the gateway in fake mode", async () => {
    gw.fake = true
    const out = await removeSynthId(ORIGINAL)
    expect(out).toMatchObject({ removed: false, reason: "fake mode" })
    expect(gw.remove).not.toHaveBeenCalled()
  })

  it("skips when the item has no time left before the reaper deadline", async () => {
    const out = await removeSynthId(ORIGINAL, { budgetMs: MIN_RUN_MS - 1 })
    expect(out).toMatchObject({ removed: false, reason: "no time left" })
    expect(gw.remove).not.toHaveBeenCalled()
  })

  it("passes the remaining budget as the request timeout", async () => {
    gw.remove.mockResolvedValue({ ok: true, buffer: CLEANED })
    await removeSynthId(ORIGINAL, { budgetMs: 120_000 })
    const timeoutMs = (gw.remove.mock.calls[0]?.[1] as { timeoutMs: number })
      .timeoutMs
    expect(timeoutMs).toBeGreaterThan(110_000)
    expect(timeoutMs).toBeLessThanOrEqual(120_000)
  })

  it("sends one image at a time to the gateway", async () => {
    let active = 0
    let maxActive = 0
    gw.remove.mockImplementation(async () => {
      active++
      maxActive = Math.max(maxActive, active)
      await new Promise((r) => setTimeout(r, 15))
      active--
      return { ok: true, buffer: CLEANED }
    })
    const outs = await Promise.all(
      Array.from({ length: 4 }, () => removeSynthId(ORIGINAL))
    )
    expect(outs.every((o) => o.removed)).toBe(true)
    expect(maxActive).toBe(1)
    expect(gw.remove).toHaveBeenCalledTimes(4)
  })

  it("a caller that waits in the queue longer than its budget gives up", async () => {
    let release!: () => void
    gw.remove.mockImplementationOnce(
      () =>
        new Promise((r) => {
          release = () => r({ ok: true, buffer: CLEANED })
        })
    )
    const first = removeSynthId(ORIGINAL)
    await vi.waitFor(() => expect(gw.remove).toHaveBeenCalledTimes(1))
    vi.useFakeTimers()
    const second = removeSynthId(ORIGINAL, { budgetMs: MIN_RUN_MS + 1_000 })
    await vi.advanceTimersByTimeAsync(1_001)
    await expect(second).resolves.toMatchObject({
      removed: false,
      reason: "gpu queue busy",
    })
    vi.useRealTimers()
    release()
    await expect(first).resolves.toMatchObject({ removed: true })
    expect(gw.remove).toHaveBeenCalledTimes(1)
  })

  it("after a timed-out call, the next call waits until the gateway is idle", async () => {
    gw.remove.mockResolvedValueOnce({
      ok: false,
      reason: "timeout",
      timedOut: true,
    })
    gw.busy.mockResolvedValueOnce(true).mockResolvedValue(false)
    vi.useFakeTimers()
    await expect(removeSynthId(ORIGINAL)).resolves.toMatchObject({
      removed: false,
      reason: "timeout",
    })
    gw.remove.mockResolvedValue({ ok: true, buffer: CLEANED })
    const next = removeSynthId(ORIGINAL)
    await vi.advanceTimersByTimeAsync(1_000)
    // gateway still busy with the abandoned image: not sent yet
    expect(gw.remove).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(5_000)
    await expect(next).resolves.toMatchObject({ removed: true })
    expect(gw.remove).toHaveBeenCalledTimes(2)
  })
})
