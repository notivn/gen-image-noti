// Schemas of the AI-account forms (shared client/server).
import { describe, expect, it } from "vitest"

import {
  addChatgptTokenSchema,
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

describe("geminiCookieSchema", () => {
  it("psid required, psidts optional, no spaces or quotes", () => {
    const ok = geminiCookieSchema.parse({
      id: ID,
      psid: "g.a000fakefakefakefakefake",
      riskAccepted: true,
      reauth,
    })
    expect(ok.psidts).toBe("")
    expect(
      geminiCookieSchema.safeParse({
        id: ID,
        psid: 'g.a000 "fake" fakefakefake',
        riskAccepted: true,
        reauth,
      }).success
    ).toBe(false)
    expect(
      geminiCookieSchema.safeParse({
        id: ID,
        psid: "short",
        riskAccepted: true,
        reauth,
      }).success
    ).toBe(false)
  })
})
