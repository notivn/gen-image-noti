// Gateway error mapping: HTTP status + body of chatgpt2api 3.2.2 / the Gemini gateway -> GatewayError code, retry
// hints and a safe Vietnamese message (no secrets, no Han characters).
import { describe, expect, it } from "vitest"

import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"

import {
  isChatgptPoolExhausted,
  ACCOUNT_ERROR_STATUS,
  GATEWAY_ERROR_CODES,
  GatewayError,
  gatewayErrorFromHttp,
  gatewayErrorFromNetwork,
  parseErrorBody,
  parseRetryAfter,
  RETRYABLE,
} from "./errors"

const HAN = /[㐀-鿿]/
const FAKE_JWT =
  "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlLXVzZXIifQ.c2lnbmF0dXJlLWZha2UtZmFrZS1mYWtl"

const v1 = (message: string, code: string) => ({
  error: { message, type: "image_generation_error", code },
})

describe("parseErrorBody", () => {
  it("reads every body shape of both gateways", () => {
    expect(parseErrorBody(v1("x", "AUTH_INVALID"))).toEqual({
      message: "x",
      code: "auth_invalid",
    })
    expect(parseErrorBody({ detail: { error: "密钥无效" } }).message).toBe(
      "密钥无效"
    )
    expect(parseErrorBody({ detail: "Invalid API key" }).message).toBe(
      "Invalid API key"
    )
    expect(
      parseErrorBody({ detail: [{ msg: "field required" }] }).message
    ).toBe("field required")
    expect(parseErrorBody({ error: "boom" }).message).toBe("boom")
    expect(parseErrorBody("plain")).toEqual({ message: "plain", code: "" })
    expect(parseErrorBody(null)).toEqual({ message: "", code: "" })
  })
})

describe("gatewayErrorFromHttp - ChatGPT", () => {
  it.each([
    [401, v1("bad", "invalid_api_key"), "GATEWAY_UNAVAILABLE"],
    [401, v1("token expired", "auth_invalid"), "auth_failed"],
    [429, v1("limit", "image_quota_exhausted"), "usage_limit"],
    [429, v1("rate", "upstream_rate_limited"), "usage_limit"],
    [503, v1("none", "no_available_account"), "usage_limit"],
    [400, v1("blocked", "content_policy_violation"), "content_policy"],
    [502, v1("text only", "upstream_text_reply"), "no_image"],
    [504, v1("poll", "image_poll_timeout"), "timeout"],
    [502, v1("down", "upstream_unavailable"), "busy"],
    [500, v1("tool", "image_tool_error"), "internal"],
    [400, v1("model", "unsupported_model"), "bad_request"],
  ] as const)("HTTP %i %j -> %s", (status, body, code) => {
    const e = gatewayErrorFromHttp("chatgpt", status, body)
    expect(e).toBeInstanceOf(GatewayError)
    expect(e.code).toBe(code)
    expect(e.retryable).toBe(RETRYABLE[code])
    expect(e.provider).toBe("chatgpt")
    expect(e.status).toBe(status)
  })

  it("content filter (zh or the gateway's Vietnamese) is content_policy with a curated message", () => {
    for (const msg of [
      "检测到敏感词，请修改后重试",
      "Phát hiện từ nhạy cảm, vui lòng sửa",
    ]) {
      const e = gatewayErrorFromHttp("chatgpt", 400, v1(msg, "bad_request"))
      expect(e.code).toBe("content_policy")
      expect(e.retryable).toBe(false)
      expect(e.userMessage).toBe(t.gatewayText.sensitive)
    }
  })

  it("falls back to the status when the code is unknown", () => {
    expect(gatewayErrorFromHttp("chatgpt", 429, {}).code).toBe("usage_limit")
    expect(gatewayErrorFromHttp("chatgpt", 504, {}).code).toBe("timeout")
    expect(gatewayErrorFromHttp("chatgpt", 503, {}).code).toBe("busy")
    expect(gatewayErrorFromHttp("chatgpt", 500, {}).code).toBe("internal")
    expect(gatewayErrorFromHttp("chatgpt", 413, {}).code).toBe("bad_request")
    expect(gatewayErrorFromHttp("chatgpt", 404, {}).code).toBe(
      "GATEWAY_UNAVAILABLE"
    )
    // an unknown 401 on ChatGPT = our key, not the account
    expect(gatewayErrorFromHttp("chatgpt", 401, {}).code).toBe(
      "GATEWAY_UNAVAILABLE"
    )
  })

  it("403 is always a configuration problem", () => {
    expect(
      gatewayErrorFromHttp("chatgpt", 403, v1("x", "auth_invalid")).code
    ).toBe("GATEWAY_UNAVAILABLE")
  })

  it("reads Retry-After (seconds or date), capped at one day", () => {
    const e = gatewayErrorFromHttp(
      "chatgpt",
      429,
      v1("x", "image_quota_exhausted"),
      "120"
    )
    expect(e.retryAfterSec).toBe(120)
    expect(parseRetryAfter("999999")).toBe(86_400)
    expect(parseRetryAfter(new Date(Date.now() + 61_000).toUTCString())).toBe(
      61
    )
    expect(parseRetryAfter("nonsense")).toBeUndefined()
    expect(parseRetryAfter(null)).toBeUndefined()
  })
})

describe("gatewayErrorFromHttp - Gemini", () => {
  it("401 Invalid API key = app key wrong; other 401 = cookie", () => {
    expect(
      gatewayErrorFromHttp("gemini", 401, { detail: "Invalid API key" }).code
    ).toBe("GATEWAY_UNAVAILABLE")
    const cookie = gatewayErrorFromHttp("gemini", 401, {
      detail: "Failed to initialize client. SECURE_1PSID cookie expired",
    })
    expect(cookie.code).toBe("auth_failed")
    expect(cookie.userMessage).toBe(t.errors.auth_failed.gemini)
  })

  it("maps 422 / 429 / 503 / 504", () => {
    expect(gatewayErrorFromHttp("gemini", 422, { detail: "x" }).code).toBe(
      "no_image"
    )
    expect(gatewayErrorFromHttp("gemini", 429, { detail: "x" }).code).toBe(
      "usage_limit"
    )
    expect(gatewayErrorFromHttp("gemini", 503, { detail: "x" }).code).toBe(
      "busy"
    )
    expect(gatewayErrorFromHttp("gemini", 504, { detail: "x" }).code).toBe(
      "timeout"
    )
  })
})

describe("GatewayError safety", () => {
  it("never carries a token or Han characters in message / userMessage / detail", () => {
    const e = gatewayErrorFromHttp(
      "chatgpt",
      500,
      v1(`未知错误 Bearer ${FAKE_JWT} access_token=${"a".repeat(60)}`, "")
    )
    for (const s of [e.message, e.userMessage]) {
      expect(s).not.toContain(FAKE_JWT)
      expect(s).not.toContain("a".repeat(60))
    }
    expect(e.detail ?? "").not.toContain(FAKE_JWT)
    expect(e.userMessage).not.toMatch(HAN)
  })

  it("every code has a Vietnamese default message and a retry flag", () => {
    for (const code of GATEWAY_ERROR_CODES) {
      const e = new GatewayError({ code, provider: "chatgpt" })
      expect(e.userMessage.length).toBeGreaterThan(5)
      expect(e.userMessage).not.toMatch(HAN)
      expect(typeof e.retryable).toBe("boolean")
    }
    expect(ACCOUNT_ERROR_STATUS.usage_limit).toBe("usage_limited")
    expect(ACCOUNT_ERROR_STATUS.auth_failed).toBe("auth_failed")
    expect(ACCOUNT_ERROR_STATUS.timeout).toBeUndefined()
  })
})

describe("gatewayErrorFromNetwork", () => {
  it("timeout vs connection refused", () => {
    expect(gatewayErrorFromNetwork("gemini", new Error("x"), true).code).toBe(
      "timeout"
    )
    const refused = Object.assign(new TypeError("fetch failed"), {
      cause: { code: "ECONNREFUSED" },
    })
    const e = gatewayErrorFromNetwork("chatgpt", refused, false)
    expect(e.code).toBe("GATEWAY_UNAVAILABLE")
    expect(e.retryable).toBe(false)
    expect(e.detail).toBe("ECONNREFUSED")
  })
})

describe("isChatgptPoolExhausted", () => {
  it("no_available_account (code or message) = the whole ChatGPT pool is out", () => {
    const byCode = gatewayErrorFromHttp("chatgpt", 429, {
      error: { message: "busy", code: "no_available_account" },
    })
    expect(byCode.code).toBe("usage_limit")
    expect(byCode.upstreamCode).toBe("no_available_account")
    expect(isChatgptPoolExhausted(byCode)).toBe(true)
    const byText = gatewayErrorFromHttp("chatgpt", 503, {
      detail: { error: "没有可用账号" },
    })
    expect(isChatgptPoolExhausted(byText)).toBe(true)
  })

  it("one account's quota is not pool exhaustion", () => {
    const quota = gatewayErrorFromHttp("chatgpt", 429, {
      error: { message: "quota", code: "image_quota_exhausted" },
    })
    expect(quota.code).toBe("usage_limit")
    expect(isChatgptPoolExhausted(quota)).toBe(false)
  })
})
