import { describe, expect, it } from "vitest"

import {
  isFinished,
  noteHighlights,
  safeReleaseUrl,
  stepRows,
} from "./update-steps"

const states = (rows: ReturnType<typeof stepRows>) =>
  rows.map((r) => `${r.step}:${r.state}`)

describe("stepRows", () => {
  it("pending: every step waits", () => {
    expect(states(stepRows({ status: "pending", step: null }))).toEqual([
      "drain:todo",
      "backup:todo",
      "pull:todo",
      "migrate:todo",
      "restart:todo",
      "healthcheck:todo",
    ])
  })

  it("running: earlier steps done, current running, rest waiting", () => {
    expect(states(stepRows({ status: "running", step: "migrate" }))).toEqual([
      "drain:done",
      "backup:done",
      "pull:done",
      "migrate:current",
      "restart:todo",
      "healthcheck:todo",
    ])
  })

  it("running without a step yet: drain is current", () => {
    expect(stepRows({ status: "running", step: null })[0]).toEqual({
      step: "drain",
      state: "current",
    })
  })

  it("succeeded: all done", () => {
    expect(
      stepRows({ status: "succeeded", step: "healthcheck" }).every(
        (r) => r.state === "done"
      )
    ).toBe(true)
  })

  it("failed at a step marks that step", () => {
    expect(states(stepRows({ status: "failed", step: "pull" }))).toEqual([
      "drain:done",
      "backup:done",
      "pull:failed",
      "migrate:todo",
      "restart:todo",
      "healthcheck:todo",
    ])
  })

  it("rollback running / rolled back adds the rollback row", () => {
    expect(stepRows({ status: "running", step: "rollback" }).at(-1)).toEqual({
      step: "rollback",
      state: "current",
    })
    const rows = stepRows({ status: "rolled_back", step: "rollback" })
    expect(rows).toHaveLength(7)
    expect(rows.at(-1)).toEqual({ step: "rollback", state: "done" })
  })

  it("isFinished", () => {
    expect(isFinished("pending")).toBe(false)
    expect(isFinished("running")).toBe(false)
    expect(isFinished("succeeded")).toBe(true)
    expect(isFinished("failed")).toBe(true)
    expect(isFinished("rolled_back")).toBe(true)
  })
})

describe("noteHighlights / safeReleaseUrl", () => {
  it("keeps the first non-empty lines without list markers", () => {
    expect(
      noteHighlights("## Mới\n\n- Thêm A\n* Sửa B\n\n- C\n- D", 3)
    ).toEqual(["Mới", "Thêm A", "Sửa B"])
  })

  it("only allows github.com links", () => {
    expect(safeReleaseUrl("https://github.com/o/r/releases/tag/v1.0.0")).toBe(
      "https://github.com/o/r/releases/tag/v1.0.0"
    )
    expect(safeReleaseUrl("javascript:alert(1)")).toBeNull()
    expect(safeReleaseUrl("https://github.com.evil.test/x")).toBeNull()
  })
})
