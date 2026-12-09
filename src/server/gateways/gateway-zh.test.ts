// Translation of gateway messages (Chinese / English / the gateway's build-time Vietnamese) and secret redaction.
import { describe, expect, it } from "vitest"

import { aiAccounts as t } from "@/lib/i18n/vi/ai-accounts"

import {
  redactSecrets,
  translateGatewayError,
  translateGatewayMessage,
} from "./gateway-zh"

const HAN = /[㐀-鿿]/

describe("translateGatewayMessage", () => {
  it.each([
    ["检测到敏感词", t.gatewayText.sensitive, "content_policy"],
    ["Phát hiện từ nhạy cảm", t.gatewayText.sensitive, "content_policy"],
    ["审核未通过", t.gatewayText.reviewFailed, "content_policy"],
    ["密钥无效", t.gatewayText.badKey, "GATEWAY_UNAVAILABLE"],
    ["Invalid API key", t.gatewayText.badKey, "GATEWAY_UNAVAILABLE"],
    ["state 不匹配", t.gatewayText.stateMismatch, "bad_request"],
  ] as const)("%s -> curated sentence", (raw, text, code) => {
    const r = translateGatewayMessage(raw)
    expect(r.matched).toBe(true)
    expect(r.text).toBe(text)
    expect(r.code).toBe(code)
  })

  it("unknown Chinese never reaches the UI", () => {
    const r = translateGatewayMessage("这是一个未知的错误信息")
    expect(r.matched).toBe(false)
    expect(r.text).toBe(t.gatewayText.generic)
    expect(r.text).not.toMatch(HAN)
  })

  it("unknown non-Chinese text is kept but redacted", () => {
    const r = translateGatewayMessage(`upstream said no ${"Z".repeat(50)}`)
    expect(r.matched).toBe(false)
    expect(r.text).toContain("upstream said no")
    expect(r.text).not.toContain("Z".repeat(50))
  })

  it("empty / non-string input", () => {
    expect(translateGatewayMessage(undefined)).toEqual({
      text: "",
      matched: false,
    })
    expect(translateGatewayError("")).toBe("")
  })
})

describe("redactSecrets", () => {
  it("strips JWTs, long base64 and caps the length", () => {
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcDEF_ghi-jkl"
    const out = redactSecrets(`token ${jwt} key ${"k".repeat(64)} end`)
    expect(out).not.toContain(jwt)
    expect(out).not.toContain("k".repeat(64))
    expect(out).toContain("end")
    expect(redactSecrets("x ".repeat(500), 50).length).toBeLessThanOrEqual(50)
  })
})
