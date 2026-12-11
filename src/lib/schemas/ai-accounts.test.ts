// Schemas of the AI-account forms (shared client/server).
import { describe, expect, it } from "vitest"

import {
  addChatgptTokenSchema,
  addGeminiAccountSchema,
  GEMINI_COOKIES_MAX,
  geminiCookieSchema,
  parseGeminiCookies,
  updateAccountSchema,
} from "./ai-accounts"

const ID = "01900000-0000-7000-8000-000000000001"
const reauth = { password: "pw-for-tests" }

describe("updateAccountSchema", () => {
  it("coerces priority, maps empty model to null", () => {
    const r = updateAccountSchema.parse({
      id: ID,
      label: "  Acc 1 ",
      priority: "5",
      defaultModel: "",
    })
    expect(r).toEqual({
      id: ID,
      label: "Acc 1",
      priority: 5,
      defaultModel: null,
    })
  })

  it.each([
    { label: "", priority: 1, defaultModel: "" },
    { label: "x", priority: 1000, defaultModel: "" },
    { label: "x", priority: 1.5, defaultModel: "" },
    { label: "x", priority: Number.NaN, defaultModel: "" },
    { label: "x", priority: 1, defaultModel: "bad model!" },
    { label: "x".repeat(61), priority: 1, defaultModel: "" },
  ])("rejects %j", (input) => {
    expect(updateAccountSchema.safeParse({ id: ID, ...input }).success).toBe(
      false
    )
  })
})

describe("addChatgptTokenSchema", () => {
  it("needs a JWT-shaped token and the risk box", () => {
    const token = "eyJhbGciOiJub25lIn0.eyJzdWIiOiJ0In0.c2ln"
    expect(
      addChatgptTokenSchema.safeParse({
        accessToken: token,
        riskAccepted: true,
        reauth,
      }).success
    ).toBe(true)
    expect(
      addChatgptTokenSchema.safeParse({
        accessToken: token,
        riskAccepted: false,
        reauth,
      }).success
    ).toBe(false)
    expect(
      addChatgptTokenSchema.safeParse({
        accessToken: "not a token",
        riskAccepted: true,
        reauth,
      }).success
    ).toBe(false)
  })
})

describe("Gemini cookie schemas", () => {
  const PSID = "g.a000fakefakefakefakefakefake076"
  const PSIDTS = "sidts-CjEBfakefakefakefakefakefake"
  const header = `SID=abc; HSID=AbC; __Secure-1PSID=${PSID}; __Secure-1PSIDTS=${PSIDTS}; OSID=os; NID=511=x`
  const parse = (cookies: string) =>
    geminiCookieSchema.safeParse({
      id: ID,
      cookies,
      riskAccepted: true,
      reauth,
    })
  const messageOf = (cookies: string) =>
    parse(cookies).error?.issues[0]?.message

  it("reads a Cookie header and a JSON export", () => {
    const h = parseGeminiCookies(`Cookie: ${header}`)
    expect(h.get("__Secure-1PSID")).toBe(PSID)
    expect(h.get("__Secure-1PSIDTS")).toBe(PSIDTS)
    expect(h.get("NID")).toBe("511=x")
    expect(h.size).toBe(6)
    const j = parseGeminiCookies(
      JSON.stringify([
        { name: "SID", value: "abc", domain: ".google.com" },
        { name: "__Secure-1PSID", value: PSID, domain: ".google.com" },
      ])
    )
    expect(j.get("SID")).toBe("abc")
    expect(j.get("__Secure-1PSID")).toBe(PSID)
    expect(parseGeminiCookies('{"SID": "a", "x": 1}').get("SID")).toBe("a")
    expect(parseGeminiCookies("[not json").size).toBe(0)
  })

  it("accepts the whole Cookie line, trimmed and without the Cookie: prefix", () => {
    const r = parse(`  Cookie: ${header}  `)
    expect(r.success && r.data.cookies).toBe(header)
  })

  it.each([
    ["", "Dán cả dòng Cookie"],
    ["just some words", "Không đọc được cookie"],
    ["SID=abc; HSID=def", "Không thấy __Secure-1PSID"],
    [
      `SID=abc; __Secure-1PSID=short; __Secure-1PSIDTS=${PSIDTS}`,
      "__Secure-1PSID không đúng dạng",
    ],
    [`SID=abc; __Secure-1PSID=${PSID}`, "Thiếu __Secure-1PSIDTS"],
    [
      `SID=a; __Secure-1PSID=${PSID}; __Secure-1PSIDTS=a b`,
      "__Secure-1PSIDTS không đúng dạng",
    ],
    // the 2 cookies alone are refused by Google since about 2026-11-19
    [
      `__Secure-1PSID=${PSID}; __Secure-1PSIDTS=${PSIDTS}`,
      "Chỉ có __Secure-1PSID",
    ],
    ["x".repeat(GEMINI_COOKIES_MAX + 1), "quá dài"],
  ])("refuses %s", (cookies, message) => {
    expect(messageOf(cookies)).toContain(message)
    expect(parse(cookies).error?.issues[0]?.path).toEqual(["cookies"])
  })

  it("add: name optional (trimmed, default empty), risk box + re-auth required", () => {
    const r = addGeminiAccountSchema.parse({
      cookies: header,
      riskAccepted: true,
      reauth,
    })
    expect(r.label).toBe("")
    expect(
      addGeminiAccountSchema.parse({
        label: "  Shop 1 ",
        cookies: header,
        riskAccepted: true,
        reauth,
      }).label
    ).toBe("Shop 1")
    expect(
      addGeminiAccountSchema.safeParse({ cookies: header, reauth }).success
    ).toBe(false)
    expect(
      addGeminiAccountSchema.safeParse({
        label: "x".repeat(61),
        cookies: header,
        riskAccepted: true,
        reauth,
      }).success
    ).toBe(false)
  })
})
