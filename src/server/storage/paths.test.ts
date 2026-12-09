import path from "node:path"
import { describe, expect, it } from "vitest"

import {
  isValidStoragePath,
  newStoragePath,
  resolveStoragePath,
} from "./paths"
import { sanitizeDownloadName } from "./media-store"

const ROOT = path.resolve("tmp-media-root")

describe("storage paths", () => {
  it("tạo đường dẫn YYYY/MM/<uuid>.<ext> theo giờ UTC", () => {
    const p = newStoragePath("image/jpeg", new Date("2026-01-31T23:30:00Z"))
    expect(p).toMatch(/^2026\/01\/[0-9a-f-]{36}\.jpg$/)
    expect(isValidStoragePath(p)).toBe(true)
    expect(newStoragePath("image/png")).toMatch(/\.png$/)
  })

  it("chỉ chấp nhận đường dẫn do hệ thống tạo, không thoát ra ngoài MEDIA_DIR", () => {
    for (const bad of [
      "../etc/passwd",
      "2026/01/../../x.jpg",
      "/abs/2026/01/x.jpg",
      "2026/13/0190a3c4-1111-7000-8000-000000000000.jpg",
      "2026/01/0190a3c4-1111-7000-8000-000000000000.svg",
      "2026\\01\\0190a3c4-1111-7000-8000-000000000000.jpg",
      "",
    ]) {
      expect(isValidStoragePath(bad), bad).toBe(false)
      expect(() => resolveStoragePath(bad, ROOT), bad).toThrow()
    }
    const ok = "2026/01/0190a3c4-1111-7000-8000-000000000000.jpg"
    expect(resolveStoragePath(ok, ROOT)).toBe(
      path.join(ROOT, "2026", "01", "0190a3c4-1111-7000-8000-000000000000.jpg")
    )
  })

  it("làm sạch tên tải về", () => {
    expect(sanitizeDownloadName("../../a/b/IMG_0001.jpg")).toBe("IMG_0001.jpg")
    expect(sanitizeDownloadName('a"b\r\n.jpg')).toBe("ab.jpg")
    expect(sanitizeDownloadName("..")).toBeNull()
    expect(sanitizeDownloadName("")).toBeNull()
  })
})
