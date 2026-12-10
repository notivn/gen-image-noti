import { describe, expect, it } from "vitest"

import { numberRanges } from "./number-ranges"

describe("numberRanges", () => {
  it("joins runs with a dash and the rest with commas", () => {
    expect(numberRanges([5, 6, 7, 8])).toBe("5-8")
    expect(numberRanges([1, 3, 4, 9])).toBe("1, 3-4, 9")
    expect(numberRanges([2])).toBe("2")
    expect(numberRanges([])).toBe("")
  })
})
