import { describe, expect, it } from "vitest"

import { formatDateTime } from "./format"

describe("formatDateTime", () => {
  it("dd/MM/yyyy HH:mm theo múi giờ, giờ 24", () => {
    const d = new Date("2026-12-09T17:05:00Z")
    expect(formatDateTime(d, "Asia/Ho_Chi_Minh")).toBe("10/12/2026 00:05")
    expect(formatDateTime(d, "UTC")).toBe("09/12/2026 17:05")
    expect(formatDateTime(null)).toBe("-")
  })
})
