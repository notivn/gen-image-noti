import path from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  isAcceptableAuthUrl,
  mediaDir,
  parseEnv,
  parseGeminiGateways,
  parseWebEnv,
  resetEnvCacheForTests,
} from "./env"

const BASE = { DATABASE_URL: "postgres://u:p@127.0.0.1:5434/genimage" }

afterEach(() => {
  vi.unstubAllEnvs()
  resetEnvCacheForTests()
})

describe("env runtime (web + worker)", () => {
  it("bắt buộc DATABASE_URL, phần còn lại có mặc định", () => {
    expect(parseEnv({}).success).toBe(false)
    const r = parseEnv(BASE)
    expect(r.success).toBe(true)
    if (!r.success) return
    expect(r.data.GATEWAY_FAKE).toBe(false)
    expect(r.data.GEMINI_GATEWAYS).toEqual([])
    expect(r.data.CHATGPT_GATEWAY_URL).toBe("http://chatgpt-gateway:80")
    expect(r.data.GEMINI_IMAGE_TEMPORARY).toBe(true)
    expect(r.data.APP_TIMEZONE).toBe("Asia/Ho_Chi_Minh")
    expect(r.data.BACKUP_KEEP_DAYS).toBe(14)
  })

  it("biến số để trống (KEY= trong .env) dùng giá trị mặc định", () => {
    const r = parseEnv({ ...BASE, DB_POOL_MAX: "", BACKUP_KEEP_DAYS: " " })
    expect(r.success).toBe(true)
    if (!r.success) return
    expect(r.data.DB_POOL_MAX).toBe(10)
    expect(r.data.BACKUP_KEEP_DAYS).toBe(14)
    expect(parseEnv({ ...BASE, DB_POOL_MAX: "0" }).success).toBe(false)
  })

  it("GATEWAY_FAKE=1 bật chế độ giả lập", () => {
    const r = parseEnv({ ...BASE, GATEWAY_FAKE: "1" })
    expect(r.success && r.data.GATEWAY_FAKE).toBe(true)
  })

  it("khoá gateway ngắn bị từ chối", () => {
    expect(
      parseEnv({ ...BASE, CHATGPT_GATEWAY_AUTH_KEY: "short" }).success
    ).toBe(false)
  })

  it("MEDIA_DIR mặc định là ./data/media", () => {
    vi.stubEnv("DATABASE_URL", BASE.DATABASE_URL)
    vi.stubEnv("MEDIA_DIR", "")
    resetEnvCacheForTests()
    expect(mediaDir()).toBe(path.resolve(process.cwd(), "data", "media"))
  })
})

describe("GEMINI_GATEWAYS", () => {
  it("đọc danh sách tên=url, bỏ dấu / cuối", () => {
    expect(
      parseGeminiGateways(
        "gemini-1=http://gemini-gateway:22222/, gemini-2=http://gemini-gateway-2:22222"
      )
    ).toEqual([
      { name: "gemini-1", url: "http://gemini-gateway:22222" },
      { name: "gemini-2", url: "http://gemini-gateway-2:22222" },
    ])
    expect(parseGeminiGateways("")).toEqual([])
    expect(parseGeminiGateways(undefined)).toEqual([])
  })

  it("báo lỗi tiếng Việt khi sai dạng, tên lặp hoặc URL có mật khẩu", () => {
    expect(() => parseGeminiGateways("gemini-1")).toThrow(/tên=http/)
    expect(() => parseGeminiGateways("a=http://x:1,a=http://y:1")).toThrow(
      /bị lặp/
    )
    expect(() => parseGeminiGateways("Bad Name=http://x:1")).toThrow()
    expect(() => parseGeminiGateways("a=http://u:p@x:1")).toThrow()
    expect(parseEnv({ ...BASE, GEMINI_GATEWAYS: "a" }).success).toBe(false)
  })
})

describe("env web", () => {
  const WEB = { ...BASE, BETTER_AUTH_SECRET: "x".repeat(32) }

  it("bắt buộc BETTER_AUTH_SECRET >= 32 ký tự và SETUP_TOKEN >= 24 nếu có", () => {
    expect(parseWebEnv(BASE).success).toBe(false)
    expect(parseWebEnv(WEB).success).toBe(true)
    expect(parseWebEnv({ ...WEB, SETUP_TOKEN: "short" }).success).toBe(false)
    expect(parseWebEnv({ ...WEB, SETUP_TOKEN: "t".repeat(24) }).success).toBe(
      true
    )
  })

  it("production bắt buộc https (trừ localhost)", () => {
    expect(isAcceptableAuthUrl("http://app.example.vn", "production")).toBe(
      false
    )
    expect(isAcceptableAuthUrl("https://app.example.vn", "production")).toBe(
      true
    )
    expect(isAcceptableAuthUrl("http://localhost:3290", "production")).toBe(
      true
    )
    expect(isAcceptableAuthUrl("http://app.example.vn", "development")).toBe(
      true
    )
    expect(
      parseWebEnv({
        ...WEB,
        NODE_ENV: "production",
        BETTER_AUTH_URL: "http://app.example.vn",
      }).success
    ).toBe(false)
  })
})
