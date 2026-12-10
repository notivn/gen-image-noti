import { describe, expect, it } from "vitest"

import {
  manageableIds,
  selectionSummary,
  toggleId,
  type SelectableBatch,
} from "./batch-selection"

const items: SelectableBatch[] = [
  { id: "a", status: "done", doneCount: 4, canManage: true },
  { id: "b", status: "running", doneCount: 1, canManage: true },
  { id: "c", status: "partial", doneCount: 2, canManage: false },
  { id: "d", status: "queued", doneCount: 0, canManage: true },
]

describe("batch selection helpers", () => {
  it("toggles an id without mutating the input", () => {
    const start = new Set(["a"])
    expect([...toggleId(start, "b")]).toEqual(["a", "b"])
    expect([...toggleId(start, "a")]).toEqual([])
    expect([...start]).toEqual(["a"])
  })

  it("select all only takes the batches the viewer may delete", () => {
    expect(manageableIds(items)).toEqual(["a", "b", "d"])
  })

  it("summary: list order, finished images, running batches", () => {
    const s = selectionSummary(items, new Set(["d", "c", "a", "b"]))
    expect(s.ids).toEqual(["a", "b", "d"])
    expect(s.images).toBe(5)
    expect(s.running).toBe(2)
    expect(selectionSummary(items, new Set())).toEqual({
      ids: [],
      images: 0,
      running: 0,
    })
  })
})
