import { describe, expect, it } from "vitest"

import { gettingStartedSteps } from "./getting-started"

const base = {
  aiAccounts: 1,
  templates: 3,
  logos: 0,
  characters: 0,
  backgrounds: 0,
  batches: 0,
}

describe("gettingStartedSteps", () => {
  it("starts with the sample character, then the optional background (same order as Hướng dẫn)", () => {
    for (const isAdmin of [true, false]) {
      const steps = gettingStartedSteps({ ...base, isAdmin })
      expect(steps.slice(0, 2).map((s) => [s.key, !!s.optional])).toEqual([
        ["character", false],
        ["background", true],
      ])
      expect(steps.at(-1)?.key).toBe("firstBatch")
    }
  })

  it("admins also set up AI accounts, prompt templates and an optional logo", () => {
    const keys = gettingStartedSteps({ ...base, isAdmin: true }).map(
      (s) => s.key
    )
    expect(keys).toEqual([
      "character",
      "background",
      "aiAccount",
      "prompt",
      "logo",
      "firstBatch",
    ])
  })

  it("ticks steps from the counts", () => {
    const steps = gettingStartedSteps({
      ...base,
      isAdmin: false,
      characters: 6,
      backgrounds: 1,
    })
    expect(steps.map((s) => s.done)).toEqual([true, true, false])
  })
})
