import { DrizzleQueryError } from "drizzle-orm/errors"
import { describe, expect, it } from "vitest"

import { safeErrorForLog, stripQueryParams } from "./safe-error"

describe("safeErrorForLog", () => {
  it("strips the params section of Drizzle query errors and keeps the pg code", () => {
    const cause = Object.assign(
      new Error(
        'duplicate key value violates unique constraint "user_email_key"'
      ),
      {
        code: "23505",
        detail: "Key (email)=(victim@example.com) already exists.",
      }
    )
    const e = new DrizzleQueryError(
      'insert into "connections" ("id","credentials_encrypted") values ($1,$2)',
      ["c0ffee", "v1.secret-ciphertext.AAAA"],
      cause
    )
    const out = safeErrorForLog(e)
    expect(out).toContain('insert into "connections"')
    expect(out).toContain("23505")
    expect(out).not.toContain("params")
    expect(out).not.toContain("secret-ciphertext")
    expect(out).not.toContain("victim@example.com")
  })

  it("redacts secrets in ordinary messages and caps the length", () => {
    const out = safeErrorForLog(
      new Error(
        `token eyJhbGciOiJSUzI1NiJ9.${"x".repeat(40)}.sig${"z".repeat(20)} rejected ${"y".repeat(1000)}`
      )
    )
    expect(out).not.toMatch(/x{20}/)
    expect(out.length).toBeLessThanOrEqual(500)
  })

  it("handles non-errors", () => {
    expect(safeErrorForLog(undefined)).toBe("unknown error")
    expect(safeErrorForLog({})).toBe("unknown error")
    expect(stripQueryParams("Failed query: select 1\nparams: a,b")).toBe(
      "Failed query: select 1"
    )
  })

  it("che cookie Gemini và Bearer trong lỗi gateway", () => {
    const out = safeErrorForLog(
      new Error(
        "gateway 401: Cookie __Secure-1PSID=g.a000abcdefghijklmnop; Authorization: Bearer abcdefghijklmnopqrstuvwxyz012345"
      )
    )
    expect(out).toContain("gateway 401")
    expect(out).not.toContain("g.a000abcdefghijklmnop")
    expect(out).not.toContain("abcdefghijklmnopqrstuvwxyz012345")
  })
})
