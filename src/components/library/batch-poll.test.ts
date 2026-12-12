// Pure rules of the batch page poller: when to poll, backoff, merging a status payload into server items, counters.
import { describe, expect, it } from "vitest"

import type {
  BatchItemView,
  BatchStatusPayload,
} from "@/server/services/library"

import {
  batchAspects,
  countItems,
  isEditToRetryItem,
  isTerminalBatch,
  isWaitingItem,
  mergeItems,
  newlyDone,
  nextPollDelay,
  POLL_INTERVAL_MS,
  POLL_MAX_BACKOFF_MS,
  shouldPoll,
  studioPrefillHref,
  zipUrl,
} from "./batch-poll"

function view(
  id: string,
  idx: number,
  extra: Partial<BatchItemView> = {}
): BatchItemView {
  return {
    id,
    idx,
    status: "queued",
    provider: null,
    errorCode: null,
    errorMessage: null,
    waitingReason: null,
    aspect: null,
    thumbAssetId: null,
    outputAssetId: null,
    width: null,
    height: null,
    downloadName: null,
    hasLogo: false,
    currentVersion: "plain",
    versions: [],
    ...extra,
  }
}

function payload(
  status: BatchStatusPayload["status"],
  items: BatchStatusPayload["items"]
): BatchStatusPayload {
  return {
    id: "b",
    status,
    count: items.length,
    doneCount: items.filter((i) => i.status === "done").length,
    failedCount: items.filter((i) => i.status === "failed").length,
    finishedAt: null,
    items,
  }
}

const live = (
  id: string,
  idx: number,
  status: BatchStatusPayload["items"][number]["status"],
  extra: Partial<BatchStatusPayload["items"][number]> = {}
) => ({
  id,
  idx,
  status,
  provider: null,
  errorCode: null,
  errorMessage: null,
  waitingReason: null,
  thumbAssetId: null,
  outputAssetId: null,
  ...extra,
})

describe("poll timing", () => {
  it("polls only running batches in a visible tab", () => {
    expect(shouldPoll("running", false)).toBe(true)
    expect(shouldPoll("queued", false)).toBe(true)
    expect(shouldPoll("running", true)).toBe(false)
    for (const s of ["done", "partial", "failed", "cancelled"]) {
      expect(isTerminalBatch(s)).toBe(true)
      expect(shouldPoll(s, false)).toBe(false)
    }
  })

  it("every 2 s, backing off after failures up to 15 s", () => {
    expect(nextPollDelay(0)).toBe(POLL_INTERVAL_MS)
    expect(nextPollDelay(1)).toBe(4000)
    expect(nextPollDelay(2)).toBe(8000)
    expect(nextPollDelay(10)).toBe(POLL_MAX_BACKOFF_MS)
  })
})

describe("mergeItems", () => {
  it("takes live status / files from the poll, keeps version facts when the output did not change", () => {
    const detail = [
      view("a", 0, {
        status: "done",
        outputAssetId: "o1",
        thumbAssetId: "t1",
        downloadName: "IMG_1.jpg",
        hasLogo: true,
        currentVersion: "v1",
        versions: [
          {
            id: "plain",
            kind: "plain",
            presetName: null,
            createdAt: "",
            outputAssetId: "o0",
            thumbAssetId: "t0",
          },
        ],
      }),
      view("b", 1),
    ]
    const merged = mergeItems(
      detail,
      payload("running", [
        live("b", 1, "done", {
          outputAssetId: "o2",
          thumbAssetId: "t2",
          width: 1024,
          height: 1024,
        }),
        live("a", 0, "done", { outputAssetId: "o1", thumbAssetId: "t1" }),
      ])
    )
    expect(merged.map((i) => i.id)).toEqual(["a", "b"])
    expect(merged[0]).toMatchObject({
      downloadName: "IMG_1.jpg",
      hasLogo: true,
      currentVersion: "v1",
    })
    expect(merged[1]).toMatchObject({
      status: "done",
      outputAssetId: "o2",
      width: 1024,
      versions: [],
    })
  })

  it("drops stale version facts when the output changed, and items missing from the poll (deleted)", () => {
    const detail = [
      view("a", 0, {
        status: "done",
        outputAssetId: "o1",
        hasLogo: true,
        downloadName: "x.jpg",
      }),
      view("gone", 1, { status: "failed" }),
    ]
    const merged = mergeItems(
      detail,
      payload("running", [live("a", 0, "done", { outputAssetId: "o9" })])
    )
    expect(merged).toHaveLength(1)
    expect(merged[0]).toMatchObject({
      outputAssetId: "o9",
      hasLogo: false,
      downloadName: null,
    })
  })
})

describe("counters", () => {
  it("counts by state; waiting is a neutral subset of queued", () => {
    const c = countItems([
      { status: "done" },
      { status: "done" },
      { status: "failed" },
      { status: "generating" },
      { status: "processing" },
      { status: "queued" },
      { status: "queued", waitingReason: "Đang chờ tài khoản AI" },
      { status: "queued", errorCode: "waiting_account", waitingReason: null },
      { status: "cancelled" },
    ])
    expect(c).toMatchObject({
      total: 9,
      done: 2,
      failed: 1,
      active: 2,
      generating: 1,
      processing: 1,
      queued: 3,
      waiting: 2,
      cancelled: 1,
      finished: 4,
      percent: 44,
    })
    expect(countItems([]).percent).toBe(0)
  })

  it("waiting and refused items are decided on the code, not the text", () => {
    expect(
      isWaitingItem({ status: "queued", errorCode: "waiting_account" })
    ).toBe(true)
    expect(isWaitingItem({ status: "queued", errorCode: null })).toBe(false)
    expect(
      isEditToRetryItem({ status: "failed", errorCode: "content_policy" })
    ).toBe(true)
    expect(isEditToRetryItem({ status: "failed", errorCode: "no_image" })).toBe(
      true
    )
    expect(isEditToRetryItem({ status: "failed", errorCode: "timeout" })).toBe(
      false
    )
    expect(
      isEditToRetryItem({ status: "queued", errorCode: "content_policy" })
    ).toBe(false)
  })

  it("newlyDone lists items that just finished", () => {
    const a = payload("running", [
      live("x", 0, "generating"),
      live("y", 1, "done"),
    ])
    const b = payload("running", [live("x", 0, "done"), live("y", 1, "done")])
    expect(newlyDone(a, b)).toEqual(["x"])
  })
})

describe("links", () => {
  it("zip url lists the chosen items", () => {
    expect(zipUrl("b1")).toBe("/api/batches/b1/download")
    expect(zipUrl("b1", ["i1", "i2"])).toBe(
      "/api/batches/b1/download?items=i1,i2"
    )
  })

  it("studio pre-fill: /studio?from=<batchId> (+ count when known)", () => {
    expect(studioPrefillHref({ id: "b1", count: 8 })).toBe(
      "/studio?from=b1&count=8"
    )
    expect(studioPrefillHref({ id: "b1" })).toBe("/studio?from=b1")
    expect(studioPrefillHref({ id: "b1", count: 0 })).toBe("/studio?from=b1")
  })
})

describe("batchAspects", () => {
  it("the batch's ratio first, then other ratios of its images once each", () => {
    expect(batchAspects("3:4", [{ aspect: null }, {}])).toBe("3:4")
    expect(
      batchAspects("3:4", [
        { aspect: "1:1" },
        { aspect: null },
        { aspect: "1:1" },
        { aspect: "3:4" },
        { aspect: "9:16" },
      ])
    ).toBe("3:4, 1:1, 9:16")
  })
})
