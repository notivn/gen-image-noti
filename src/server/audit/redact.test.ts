import { describe, expect, it } from "vitest"

import { capJson } from "./cap-json"
import {
  containsSecretValue,
  isSecretKeyName,
  redact,
  redactString,
  redactUrl,
} from "./redact"

describe("redact", () => {
  it("redacts secret-named keys at any depth", () => {
    const out = redact({
      email: "a@b.vn",
      password: "hunter2",
      nested: { apiKey: "x", list: [{ access_token: "y" }] },
      headers: { Authorization: "Bearer abc", cookie: "a=b" },
    }) as Record<string, unknown>
    expect(out).toEqual({
      email: "a@b.vn",
      password: "[redacted]",
      nested: { apiKey: "[redacted]", list: [{ access_token: "[redacted]" }] },
      headers: { Authorization: "[redacted]", cookie: "[redacted]" },
    })
  })

  it("matches secret key names in any casing / separator style", () => {
    for (const k of [
      "CHATGPT_GATEWAY_AUTH_KEY",
      "geminiGatewayApiKey",
      "newPassword",
      "secure_1psid",
      "__Secure-1PSIDTS",
      "x-api-key",
    ])
      expect(isSecretKeyName(k), k).toBe(true)
    for (const k of ["email", "gatewayRef", "idempotencyKey", "maxTokens"])
      expect(isSecretKeyName(k), k).toBe(false)
  })

  it("redacts ChatGPT JWTs, session cookies and Gemini cookies inside strings", () => {
    const jwt =
      "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEyMyJ9.c2lnbmF0dXJlLXZhbHVl"
    expect(redactString(`token ${jwt} end`)).toBe(
      "token eyJ...[redacted-jwt] end"
    )
    expect(
      redactString(
        "__Secure-next-auth.session-token=abc.def; __Secure-1PSID=g.a000; __Secure-1PSIDTS=sidts-x"
      )
    ).toBe(
      "__Secure-next-auth.session-token=[redacted]; __Secure-1PSID=[redacted]; __Secure-1PSIDTS=[redacted]"
    )
    expect(redactString('{"accessToken":"abc","user":"x"}')).toBe(
      '{"accessToken":"[redacted]","user":"x"}'
    )
  })

  it("redacts GitHub tokens, bearer values and URL passwords", () => {
    expect(redactString("ghp_" + "a".repeat(36))).toBe("gh...[redacted]")
    expect(
      redactString("Authorization: Bearer abcdefghijklmnopqrstuvwxyz")
    ).toBe("Authorization: Bearer [redacted]")
    expect(
      redactString("postgres://genimage:supersecret@127.0.0.1:5434/genimage")
    ).toBe("postgres://genimage:[redacted]@127.0.0.1:5434/genimage")
  })

  it("redacts share-link tokens in paths, URLs and an encoded ?next=", () => {
    const token = "Ab0_-".repeat(8) + "xyz"
    expect(token).toHaveLength(43)
    expect(redactString(`GET /s/${token}/image 200`)).toBe(
      "GET /s/[redacted]/image 200"
    )
    expect(redactString(`https://anh.example.vn/s/${token}`)).toBe(
      "https://anh.example.vn/s/[redacted]"
    )
    expect(redactString(`/login?next=%2Fs%2F${token}`)).toBe(
      "/login?next=%2Fs%2F[redacted]"
    )
    expect(containsSecretValue(`/s/${token}`)).toBe(true)
    // ordinary paths are kept
    expect(redactString("/settings/users /library/shares")).toBe(
      "/settings/users /library/shares"
    )
  })

  it("redactUrl keeps scheme/host/path and drops the query string", () => {
    expect(redactUrl("https://x.example/a/b?sig=1&x=2")).toBe(
      "https://x.example/a/b?[redacted]"
    )
  })

  it("keeps ordinary Vietnamese text, ids and times", () => {
    const s =
      "Ảnh số 3 lỗi lúc 10:30, lô 0190a3c4-1111-7000-8000-000000000000, 4/20 ảnh"
    expect(redactString(s)).toBe(s)
    expect(containsSecretValue(s)).toBe(false)
    expect(containsSecretValue("ghp_" + "b".repeat(36))).toBe(true)
  })
})

describe("capJson", () => {
  it("keeps small values and truncates big ones", () => {
    expect(capJson({ a: 1 }, 100)).toEqual({
      json: { a: 1 },
      bytes: 7,
      truncated: false,
    })
    const big = capJson({ text: "x".repeat(500) }, 100)
    expect(big.truncated).toBe(true)
    expect((big.json as { _truncated: boolean })._truncated).toBe(true)
  })

  it("redacts before capping", () => {
    expect(capJson({ password: "p" }, 100).json).toEqual({
      password: "[redacted]",
    })
  })
})
