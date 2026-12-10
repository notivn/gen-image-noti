// Schemas of the AI-account forms (shared client/server).
import { describe, expect, it } from "vitest"

import {
  addChatgptTokenSchema,
  addGeminiAccountSchema,
  extractGeminiCookie,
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
  const PSID = "g.a000fakefakefakefakefakefake076"
  const PSIDTS = "sidts-CjEBfakefakefakefakefakefake"
  const header = `SID=abc; __Secure-1PSID=${PSID}; __Secure-1PSIDTS=${PSIDTS}; NID=1`
  const ok = (psid: string, psidts: string) =>
    geminiCookieSchema.safeParse({
      id: ID,
      psid,
      psidts,
      riskAccepted: true,
      reauth,
    })

  it("extracts the bare value from what is pasted in one field", () => {
    expect(extractGeminiCookie(` ${PSID} `, "__Secure-1PSID")).toBe(PSID)
    expect(extractGeminiCookie(`"${PSID}"`, "__Secure-1PSID")).toBe(PSID)
    expect(
      extractGeminiCookie(`__Secure-1PSID=${PSID};`, "__Secure-1PSID")
    ).toBe(PSID)
    expect(extractGeminiCookie(header, "__Secure-1PSID")).toBe(PSID)
    expect(extractGeminiCookie(`Cookie: ${header}`, "__Secure-1PSIDTS")).toBe(
      PSIDTS
    )
    // 1PSID never matches 1PSIDTS, a header without the cookie gives ""
    expect(
      extractGeminiCookie(`__Secure-1PSIDTS=${PSIDTS}`, "__Secure-1PSID")
    ).toBe("")
    expect(extractGeminiCookie("SID=abc; HSID=def", "__Secure-1PSID")).toBe("")
  })

  it("accepts the 2 values, alone or pasted with their names", () => {
    const r = ok(` ${PSID} `, `__Secure-1PSIDTS=${PSIDTS};`)
    expect(r.success && r.data).toMatchObject({ psid: PSID, psidts: PSIDTS })
    const h = ok(header, header)
    expect(h.success && h.data).toMatchObject({ psid: PSID, psidts: PSIDTS })
  })

  it.each([
    ["", PSIDTS, "psid"],
    [PSID, "", "psidts"],
    ["short", PSIDTS, "psid"],
    ["SID=abc; HSID=def", PSIDTS, "psid"],
    [PSIDTS, PSIDTS, "psid"], // 1PSIDTS pasted in the 1PSID field
    [PSID, "has spaces in it, not a cookie value", "psidts"],
    ["x".repeat(GEMINI_COOKIES_MAX + 1), PSIDTS, "psid"],
  ])("refuses psid=%s psidts=%s (error on %s)", (psid, psidts, field) => {
    const r = ok(psid, psidts)
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]?.path).toEqual([field])
  })

  it("add: name optional (trimmed, default empty), risk box + re-auth required", () => {
    const r = addGeminiAccountSchema.parse({
      psid: PSID,
      psidts: PSIDTS,
      riskAccepted: true,
      reauth,
    })
    expect(r.label).toBe("")
    expect(
      addGeminiAccountSchema.parse({
        label: "  Shop 1 ",
        psid: PSID,
        psidts: PSIDTS,
        riskAccepted: true,
        reauth,
      }).label
    ).toBe("Shop 1")
    expect(
      addGeminiAccountSchema.safeParse({ psid: PSID, psidts: PSIDTS, reauth })
        .success
    ).toBe(false)
    expect(
      addGeminiAccountSchema.safeParse({
        label: "x".repeat(61),
        psid: PSID,
        psidts: PSIDTS,
        riskAccepted: true,
        reauth,
      }).success
    ).toBe(false)
  })
})
