import { describe, expect, it } from "vitest"

import { isCrossOriginRequest } from "./origin"

const req = (headers: Record<string, string>) =>
  new Request("http://localhost/api/uploads", { method: "POST", headers })

describe("isCrossOriginRequest", () => {
  it("cho phép khi không có Origin hoặc cùng host", () => {
    expect(isCrossOriginRequest(req({ host: "anh.shop.vn" }))).toBe(false)
    expect(
      isCrossOriginRequest(
        req({ host: "anh.shop.vn", origin: "https://anh.shop.vn" })
      )
    ).toBe(false)
    expect(
      isCrossOriginRequest(
        req({
          host: "web:3000",
          "x-forwarded-host": "anh.shop.vn",
          origin: "https://anh.shop.vn",
        })
      )
    ).toBe(false)
  })

  it("chặn Origin khác host và Origin hỏng", () => {
    expect(
      isCrossOriginRequest(
        req({ host: "anh.shop.vn", origin: "https://evil.shop.vn" })
      )
    ).toBe(true)
    expect(
      isCrossOriginRequest(req({ host: "anh.shop.vn", origin: "null" }))
    ).toBe(true)
  })
})
