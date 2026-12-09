import { describe, expect, it } from "vitest"

import { imageProcessingFormSchema } from "./settings"

const valid = {
  jpgQuality: 95,
  keepMaster: true,
  watermarkRemoval: true,
  exifDaysBack: 30,
  maxUploadEdge: 4096,
  retentionDays: null,
}

describe("imageProcessingFormSchema", () => {
  it("accepts the defaults", () => {
    expect(imageProcessingFormSchema.safeParse(valid).success).toBe(true)
  })

  it("rejects out-of-range numbers with a Vietnamese message", () => {
    const res = imageProcessingFormSchema.safeParse({ ...valid, jpgQuality: 101 })
    expect(res.success).toBe(false)
    expect(res.error?.issues[0]?.path).toEqual(["jpgQuality"])
    expect(res.error?.issues[0]?.message).toContain("60 đến 100")
  })

  it("rejects fractional retention days", () => {
    expect(
      imageProcessingFormSchema.safeParse({ ...valid, retentionDays: 1.5 }).success
    ).toBe(false)
  })
})
