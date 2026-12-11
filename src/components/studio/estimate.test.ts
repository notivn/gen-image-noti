import { describe, expect, it } from "vitest"

import { estimateMinutes } from "./estimate"

describe("estimateMinutes", () => {
  it("uses 2 slots per ChatGPT account and 1 per Gemini instance", () => {
    expect(estimateMinutes(8, "auto", { chatgpt: 1, gemini: 2 })).toEqual({
      min: 2,
      max: 8,
      accounts: 3,
    })
    expect(estimateMinutes(8, "gemini", { chatgpt: 1, gemini: 2 })).toEqual({
      min: 4,
      max: 16,
      accounts: 2,
    })
    expect(estimateMinutes(1, "chatgpt", { chatgpt: 1, gemini: 0 })).toEqual({
      min: 1,
      max: 4,
      accounts: 1,
    })
  })
  it("random: one image per account of either provider", () => {
    expect(estimateMinutes(6, "random", { chatgpt: 1, gemini: 2 })).toEqual({
      min: 2,
      max: 8,
      accounts: 3,
    })
  })
  it("null when nothing can run", () => {
    expect(estimateMinutes(4, "chatgpt", { chatgpt: 0, gemini: 3 })).toBeNull()
  })
})
