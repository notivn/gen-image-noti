import { describe, expect, it } from "vitest"

import { imageProcessingFormSchema, normalizePhoneDevices } from "./settings"

const valid = {
  jpgQuality: 95,
  keepMaster: true,
  watermarkRemoval: true,
  synthidRemoval: false,
  exifDaysBack: 30,
  maxUploadEdge: 4096,
  retentionDays: null,
  phoneDevices: null,
}

describe("imageProcessingFormSchema", () => {
  it("accepts the defaults", () => {
    expect(imageProcessingFormSchema.safeParse(valid).success).toBe(true)
  })

  it("rejects out-of-range numbers with a Vietnamese message", () => {
    const res = imageProcessingFormSchema.safeParse({
      ...valid,
      jpgQuality: 101,
    })
    expect(res.success).toBe(false)
    expect(res.error?.issues[0]?.path).toEqual(["jpgQuality"])
    expect(res.error?.issues[0]?.message).toContain("60 đến 100")
  })

  it("rejects fractional retention days", () => {
    expect(
      imageProcessingFormSchema.safeParse({ ...valid, retentionDays: 1.5 })
        .success
    ).toBe(false)
  })
})

describe("phone device selection", () => {
  const known = ["iPhone 15", "SM-S928B", "Pixel 7"]

  it("accepts null (every phone) and a non-empty list", () => {
    expect(imageProcessingFormSchema.safeParse(valid).success).toBe(true)
    expect(
      imageProcessingFormSchema.safeParse({
        ...valid,
        phoneDevices: ["iPhone 15"],
      }).success
    ).toBe(true)
  })

  it("rejects an empty list with a Vietnamese message", () => {
    const res = imageProcessingFormSchema.safeParse({
      ...valid,
      phoneDevices: [],
    })
    expect(res.success).toBe(false)
    expect(res.error?.issues[0]?.path).toEqual(["phoneDevices"])
    expect(res.error?.issues[0]?.message).toContain("Tất cả")
  })

  it("normalises: unknown ids dropped, known order kept, full list -> null", () => {
    expect(normalizePhoneDevices(null, known)).toBeNull()
    expect(
      normalizePhoneDevices(["Pixel 7", "nope", "iPhone 15", "Pixel 7"], known)
    ).toEqual(["iPhone 15", "Pixel 7"])
    expect(
      normalizePhoneDevices(["Pixel 7", "SM-S928B", "iPhone 15"], known)
    ).toBeNull()
    expect(normalizePhoneDevices(["nope"], known)).toEqual([])
  })
})
