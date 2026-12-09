// The logo preview box must be the compositor's rect (computeLogoRect) expressed in percent of the image.
import { describe, expect, it } from "vitest"

import { computeLogoRect, DEFAULT_LOGO_PLACEMENT } from "@/lib/logo-grid"

import { logoOverlayBox } from "./logo-overlay"

describe("logoOverlayBox", () => {
  it("matches computeLogoRect on the real image size", () => {
    const image = { width: 1024, height: 1536 }
    const logo = { width: 400, height: 100 }
    const placement = { row: 5, col: 4, opacity: 0.8, scale: 0.8, padding: 0.1 }
    const box = logoOverlayBox(image, logo, placement)!
    const rect = computeLogoRect(image.width, image.height, {
      ...placement,
      logoW: logo.width,
      logoH: logo.height,
    })
    expect(parseFloat(box.left)).toBeCloseTo((rect.left / image.width) * 100, 3)
    expect(parseFloat(box.top)).toBeCloseTo((rect.top / image.height) * 100, 3)
    expect(parseFloat(box.width)).toBeCloseTo(
      (rect.width / image.width) * 100,
      3
    )
    expect(parseFloat(box.height)).toBeCloseTo(
      (rect.height / image.height) * 100,
      3
    )
  })

  it("stays inside the bottom-right cell by default", () => {
    const box = logoOverlayBox(
      { width: 600, height: 600 },
      { width: 1, height: 1 },
      DEFAULT_LOGO_PLACEMENT
    )!
    expect(parseFloat(box.left)).toBeGreaterThanOrEqual((5 / 6) * 100 - 0.001)
    expect(parseFloat(box.left) + parseFloat(box.width)).toBeLessThanOrEqual(
      100
    )
  })

  it("draws nothing at opacity 0 or without an image size", () => {
    expect(
      logoOverlayBox(
        { width: 10, height: 10 },
        { width: 1, height: 1 },
        { ...DEFAULT_LOGO_PLACEMENT, opacity: 0 }
      )
    ).toBeNull()
    expect(
      logoOverlayBox(
        { width: 0, height: 10 },
        { width: 1, height: 1 },
        DEFAULT_LOGO_PLACEMENT
      )
    ).toBeNull()
  })
})
