// ChatGPT pool admin helpers: OAuth callback normalisation (only platform.openai.com, only code + state), account row
// parsing (no token fields survive), e-mail masking, JWT exp.
import { afterEach, describe, expect, it, vi } from "vitest"

import { isGatewayAdminError } from "./admin-error"
import {
  decodeJwtExp,
  listChatgptGatewayAccounts,
  maskEmail,
  normalizeOAuthCallback,
  toAccount,
} from "./chatgpt-accounts"

vi.mock("../config", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../config")>()
  return {
    ...orig,
    chatgptGatewayConfig: () => ({
      url: "http://chatgpt.test",
      authKey: "test-chatgpt-key-0123456789abcdef0123456789",
    }),
  }
})

// listChatgptGatewayAccounts asks isAdminFake() -> env(), which needs a full
// runtime env (DATABASE_URL...). Pin real mode so the test runs without .env.
vi.mock("./fake-admin", async (importOriginal) => {
  const orig = await importOriginal<typeof import("./fake-admin")>()
  return { ...orig, isAdminFake: () => false }
})

const SESSION = "sess_abcdefgh"
const CODE = "ac_0123456789abcdef"

function rejects(fn: () => unknown): void {
  let err: unknown
  try {
    fn()
  } catch (e) {
    err = e
  }
  expect(isGatewayAdminError(err)).toBe(true)
}

describe("normalizeOAuthCallback", () => {
  it("keeps only code + state of the platform callback", () => {
    const out = normalizeOAuthCallback(
      `https://platform.openai.com/auth/callback?code=${CODE}&state=${SESSION}.nonce&scope=x`,
      SESSION
    )
    const u = new URL(out)
    expect(u.origin + u.pathname).toBe(
      "https://platform.openai.com/auth/callback"
    )
    expect(u.searchParams.get("code")).toBe(CODE)
    expect(u.searchParams.get("state")).toBe(`${SESSION}.nonce`)
    expect(u.searchParams.get("scope")).toBeNull()
  })

  it("accepts a bare code", () => {
    expect(normalizeOAuthCallback(`  ${CODE} `, SESSION)).toBe(CODE)
  })

  it.each([
    "",
    "http://platform.openai.com/auth/callback?code=ac_0123456789",
    "https://evil.example/auth/callback?code=ac_0123456789",
    "https://platform.openai.com:8443/auth/callback?code=ac_0123456789",
    "https://user:pw@platform.openai.com/auth/callback?code=ac_0123456789",
    "https://platform.openai.com/other?code=ac_0123456789",
    "https://platform.openai.com/auth/callback?error=access_denied",
    "javascript:alert(1)",
    "short",
    `https://platform.openai.com/auth/callback?code=${CODE}&state=other_session.n`,
  ])("rejects %s", (raw) => {
    rejects(() => normalizeOAuthCallback(raw, SESSION))
  })
})

describe("toAccount", () => {
  const row = {
    id: "acct_0123456789abcdef01234567",
    email: "anh.ba@gmail.com",
    status_category: "limited",
    status_reason_code: "",
    plan_label: "Plus",
    refresh_token_status: "valid",
    access_token_status: "valid",
    access_token_expires_at: 1_900_000_000,
    quota_state: "exhausted",
    quota_remaining: 0,
    quota_reset_at: 1_900_000_100,
    available: false,
    access_token: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig-fake",
    refresh_token: "rt_fake_refresh_token_for_tests",
    success_count: 3,
    failure_count: -1,
  }

  it("parses safe fields only", () => {
    const acc = toAccount(row)!
    expect(acc.id).toBe(row.id)
    expect(acc.emailHint).toBe("a***@gmail.com")
    expect(acc.status).toBe("limited")
    expect(acc.planType).toBe("Plus")
    expect(acc.autoRenew).toBe(true)
    expect(acc.accessExpiresAt).toBe(new Date(1_900_000_000_000).toISOString())
    expect(acc.imageQuota).toEqual({
      state: "exhausted",
      remaining: 0,
      resetAt: new Date(1_900_000_100_000).toISOString(),
    })
    expect(acc.failureCount).toBe(0)
    const json = JSON.stringify(acc)
    expect(json).not.toContain("eyJ")
    expect(json).not.toContain("rt_fake")
    expect(json).not.toContain("anh.ba")
  })

  it("rejects ids that are not pool ids; hides a Chinese plan label", () => {
    expect(toAccount({ ...row, id: "../admin" })).toBeNull()
    expect(toAccount(null)).toBeNull()
    expect(toAccount({ ...row, plan_label: "未知" })!.planType).toBeNull()
  })
})

describe("maskEmail / decodeJwtExp", () => {
  it("masks", () => {
    expect(maskEmail("x@y.z")).toBe("x***@y.z")
    expect(maskEmail("not-an-email")).toBe("")
  })

  it("reads exp without verifying", () => {
    const payload = Buffer.from(
      JSON.stringify({ exp: 1_900_000_000 })
    ).toString("base64url")
    expect(decodeJwtExp(`eyJhbGciOiJub25lIn0.${payload}.sig`)).toBe(
      1_900_000_000
    )
    expect(decodeJwtExp("garbage")).toBeNull()
  })
})

describe("listChatgptGatewayAccounts", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })
  const reply = (body: unknown) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify(body), {
            status: 200,
            headers: { "content-type": "application/json" },
          })
      )
    )

  it("a 200 without an items array is an error, never an empty pool (a sync would delete every ChatGPT row)", async () => {
    reply({ detail: "maintenance" })
    const err = await listChatgptGatewayAccounts().catch((e: unknown) => e)
    expect(isGatewayAdminError(err)).toBe(true)
    reply(["not", "an", "object"])
    expect(
      isGatewayAdminError(
        await listChatgptGatewayAccounts().catch((e: unknown) => e)
      )
    ).toBe(true)
  })

  it("an empty items array is a real empty pool", async () => {
    reply({ items: [], total: 0 })
    expect(await listChatgptGatewayAccounts()).toEqual([])
  })
})
