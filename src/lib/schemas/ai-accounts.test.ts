// Schemas of the AI-account forms (shared client/server).
import { describe, expect, it } from "vitest"

import {
  addChatgptTokenSchema,
  addGeminiAccountSchema,
  deleteAccountSchema,
  GEMINI_COOKIES_MAX,
  geminiCookieSchema,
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
  const header =
    "SID=abc; __Secure-1PSID=g.a000fakefakefakefakefake; __Secure-1PSIDTS=sidts-x"

  it.each([
    header,
    "g.a000fakefakefakefakefakefakefake",
    '[{"name":"__Secure-1PSID","value":"g.a000fake"}]',
    ".google.com	TRUE	/	TRUE	0	__Secure-1PSID	g.a000fake",
  ])("accepts %s", (cookies) => {
    expect(
      geminiCookieSchema.safeParse({
        id: ID,
        cookies,
        riskAccepted: true,
        reauth,
      }).success
    ).toBe(true)
  })

  it.each([
    "",
    "short",
    "SID=abc; HSID=def; SSID=ghi; APISID=jkl",
    "x".repeat(GEMINI_COOKIES_MAX + 1),
  ])("refuses %s", (cookies) => {
    expect(
      geminiCookieSchema.safeParse({
        id: ID,
        cookies,
        riskAccepted: true,
        reauth,
      }).success
    ).toBe(false)
  })

  it("add: name optional (trimmed, default empty), risk box + re-auth required", () => {
    const r = addGeminiAccountSchema.parse({
      cookies: ` ${header} `,
      riskAccepted: true,
      reauth,
    })
    expect(r.label).toBe("")
    expect(r.cookies).toBe(header)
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

  it("delete needs re-auth", () => {
    expect(deleteAccountSchema.safeParse({ id: ID, reauth }).success).toBe(true)
    expect(deleteAccountSchema.safeParse({ id: ID }).success).toBe(false)
  })
})
