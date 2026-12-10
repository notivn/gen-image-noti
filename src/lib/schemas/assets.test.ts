// Kho schemas: bulk variation paste, tags, prompt template and logo preset validation (Vietnamese messages).
import { describe, expect, it } from "vitest"

import {
  logoPresetSchema,
  parseTags,
  parseVariationLines,
  promptTemplateSchema,
  VARIATIONS_MAX,
} from "./assets"

const UUID = "0190a5b4-1c2d-7e3f-8a9b-0c1d2e3f4a5b"

describe("parseVariationLines", () => {
  it("one per line: trims, drops blanks, bullets, numbering and duplicates", () => {
    const text = [
      "  close-up, window light ",
      "",
      "- on a desk",
      "2. outdoor balcony",
      "• night lamp",
      "Close-up, window light",
      "\t",
      "on   a   sofa",
    ].join("\r\n")
    expect(parseVariationLines(text)).toEqual([
      "close-up, window light",
      "on a desk",
      "outdoor balcony",
      "night lamp",
      "on a sofa",
    ])
  })

  it("keeps at most VARIATIONS_MAX lines", () => {
    const text = Array.from({ length: 60 }, (_, i) => `v${i}`).join("\n")
    expect(parseVariationLines(text)).toHaveLength(VARIATIONS_MAX)
  })
})

describe("parseTags", () => {
  it("splits on commas / semicolons / new lines, unique case-insensitive", () => {
    expect(parseTags("nữ, 25-30 tuổi; công sở\nNữ, ")).toEqual([
      "nữ",
      "25-30 tuổi",
      "công sở",
    ])
  })
})

const template = {
  name: "Feedback mỹ phẩm",
  description: "",
  mode: "feedback",
  body: "A realistic smartphone photo of the product in hand.",
  variations: ["close-up", "on a desk"],
  defaultCount: 4,
  defaultAspect: "4:5",
  providerPref: "auto",
  active: true,
}

describe("promptTemplateSchema", () => {
  it("accepts a valid template", () => {
    expect(promptTemplateSchema.safeParse(template).success).toBe(true)
  })

  it("rejects a short body, an empty name and an out-of-range count in Vietnamese", () => {
    const res = promptTemplateSchema.safeParse({
      ...template,
      name: "  ",
      body: "too short",
      defaultCount: 21,
    })
    expect(res.success).toBe(false)
    const byPath = Object.fromEntries(
      res.error!.issues.map((i) => [i.path.join("."), i.message])
    )
    expect(byPath.name).toBe("Nhập tên.")
    expect(byPath.body).toContain("10 ký tự")
    expect(byPath.defaultCount).toContain("1 đến 20")
  })

  it("rejects unknown mode / aspect / provider", () => {
    for (const patch of [
      { mode: "video" },
      { defaultAspect: "2:1" },
      { providerPref: "midjourney" },
    ])
      expect(
        promptTemplateSchema.safeParse({ ...template, ...patch }).success
      ).toBe(false)
  })
})

describe("logoPresetSchema", () => {
  const preset = {
    name: "Logo góc phải",
    assetId: UUID,
    x: 11 / 12,
    y: 11 / 12,
    opacity: 0.9,
    scale: 0.8,
    padding: 0.1,
    isDefault: false,
  }

  it("accepts the editor defaults", () => {
    expect(logoPresetSchema.safeParse(preset).success).toBe(true)
  })

  it("free center: x / y are fractions 0..1 (edges and between two cells allowed)", () => {
    for (const ok of [
      { x: 0, y: 1 },
      { x: 0.5, y: 0.5 },
      { x: 2 / 6, y: 0.25 },
    ])
      expect(logoPresetSchema.safeParse({ ...preset, ...ok }).success).toBe(
        true
      )
    for (const bad of [{ x: 1.01 }, { y: -0.01 }, { x: Number.NaN }])
      expect(logoPresetSchema.safeParse({ ...preset, ...bad }).success).toBe(
        false
      )
    const { x: _x, ...noX } = preset
    expect(logoPresetSchema.safeParse(noX).success).toBe(false)
  })

  it("opacity 5-100%, scale 10-100%, padding 0-40% (the stricter logo-grid cap)", () => {
    expect(logoPresetSchema.safeParse({ ...preset, opacity: 0 }).success).toBe(
      false
    )
    expect(
      logoPresetSchema.safeParse({ ...preset, opacity: 1.01 }).success
    ).toBe(false)
    expect(logoPresetSchema.safeParse({ ...preset, scale: 0.05 }).success).toBe(
      false
    )
    expect(
      logoPresetSchema.safeParse({ ...preset, padding: 0.45 }).success
    ).toBe(false)
    expect(
      logoPresetSchema.safeParse({ ...preset, padding: 0.4 }).success
    ).toBe(true)
  })

  it("needs a logo asset id", () => {
    const res = logoPresetSchema.safeParse({ ...preset, assetId: "" })
    expect(res.success).toBe(false)
    expect(res.error!.issues[0]!.path).toEqual(["assetId"])
  })
})
