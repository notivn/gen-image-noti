// generate-item handler during an update drain: the job is postponed with the SAME data; when the re-send fails the
// item is marked enqueue_failed instead of hanging as queued without a job.
import { beforeEach, describe, expect, it, vi } from "vitest"

const calls = vi.hoisted(() => ({
  enqueued: [] as { data: unknown; after?: number }[],
  failed: [] as string[][],
  enqueueError: null as Error | null,
}))

vi.mock("@/server/generation/drain", () => ({
  DRAIN_RETRY_AFTER_SEC: 60,
  checkDrain: async () => ({ requestId: "req" }),
}))
vi.mock("@/server/generation/enqueue", () => ({
  enqueueItem: async (data: unknown, after?: number) => {
    if (calls.enqueueError) throw calls.enqueueError
    calls.enqueued.push({ data, after })
  },
  markItemsEnqueueFailed: async (ids: string[]) => {
    calls.failed.push(ids)
  },
}))
vi.mock("@/server/generation/runner", () => ({
  runGenerateItem: async () => {
    throw new Error("must not run during a drain")
  },
}))

import { generateItemJob } from "./generate-item"

const ctx = {
  jobId: "1",
  signal: new AbortController().signal,
  log: () => {},
}

describe("generate-item during an update drain", () => {
  beforeEach(() => {
    calls.enqueued.length = 0
    calls.failed.length = 0
    calls.enqueueError = null
  })

  it("postpones the job with the same data", async () => {
    const data = { itemId: "i-1", retry: 1, exclude: ["a"], waitSince: 5 }
    await expect(generateItemJob.handler(data, ctx)).resolves.toEqual({
      skipped: "update_drain",
    })
    expect(calls.enqueued).toEqual([{ data, after: 60 }])
    expect(calls.failed).toEqual([])
  })

  it("a failed re-send marks the item enqueue_failed", async () => {
    calls.enqueueError = new Error("pg-boss down")
    await expect(
      generateItemJob.handler({ itemId: "i-2" }, ctx)
    ).resolves.toMatchObject({ skipped: "update_drain", enqueueFailed: true })
    expect(calls.failed).toEqual([["i-2"]])
  })
})
