// scaledSize: client-side downscale rule (> maxEdge on the longest edge, aspect kept).
import { describe, expect, it } from "vitest"

import { scaledSize } from "./upload-client"

describe("scaledSize", () => {
  it("keeps photos within the limit", () => {
    expect(scaledSize(4000, 3000, 4096)).toEqual({
      width: 4000,
      height: 3000,
      scaled: false,
    })
  })
  it("scales the longest edge down to the limit, aspect kept", () => {
    expect(scaledSize(8192, 6144, 4096)).toEqual({
      width: 4096,
      height: 3072,
      scaled: true,
    })
    expect(scaledSize(3000, 9000, 4096)).toEqual({
      width: 1365,
      height: 4096,
      scaled: true,
    })
  })
})
