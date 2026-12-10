// ai_accounts service (DB): pool / instance sync, worker helpers (markAccountStatus, incrementImagesToday with the
// local-midnight rollover, reactivateExpiredLimits), usable list. Sync tests run inside a rolled-back transaction
// (they delete / disable rows of their provider), the others use unique gateway refs, so the file can share the test
// database with other files.
import { randomBytes } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { afterAll, describe, expect, it } from "vitest"

import { db, type DbOrTx } from "@/server/db"
import { aiAccounts } from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"
import type { ChatgptGatewayAccount } from "@/server/gateways/admin/chatgpt-accounts"
import type { GeminiGatewayAccount } from "@/server/gateways/admin/gemini-admin"

import {
  applyChatgptPool,
  applyGeminiAccounts,
  chatgptRowState,
  coolDownAccounts,
  DEFAULT_LIMIT_MINUTES,
  getAiAccount,
  incrementImagesToday,
  listUsableAccounts,
  markAccountStatus,
  reactivateExpiredLimits,
} from "./ai-accounts"

const hex = (n: number) => randomBytes(n).toString("hex").slice(0, n)
const acctId = () => `acct_${hex(24)}`

function poolAccount(
  over: Partial<ChatgptGatewayAccount> = {}
): ChatgptGatewayAccount {
  return {
    id: acctId(),
    emailHint: "t***@example.com",
    status: "normal",
    reasonCode: "",
    statusReason: null,
    planType: "Plus",
    hasRefreshToken: true,
    autoRenew: true,
    accessTokenStatus: "valid",
    accessExpiresAt: "2030-01-01T00:00:00.000Z",
    available: true,
    lastError: null,
    imageQuota: { state: "available", remaining: 10, resetAt: null },
    successCount: 0,
    failureCount: 0,
    ...over,
  }
}

const gaccId = () => `gacc_${hex(24)}`

function geminiAccount(
  over: Partial<GeminiGatewayAccount> = {}
): GeminiGatewayAccount {
  return {
    id: gaccId(),
    label: "Gemini test",
    enabled: true,
    ready: true,
    status: "ready",
    lastError: null,
    psidHint: "g.a0…abcd",
    hasPsidts: true,
    createdAt: null,
    updatedAt: null,
    ...over,
  }
}

class Rollback extends Error {}
async function inRollback(fn: (tx: DbOrTx) => Promise<void>): Promise<void> {
  await db
    .transaction(async (tx) => {
      await fn(tx)
      throw new Rollback()
    })
    .catch((e: unknown) => {
      if (!(e instanceof Rollback)) throw e
    })
}

const created: string[] = []
async function insertRow(
  over: Partial<typeof aiAccounts.$inferInsert> = {}
): Promise<string> {
  const [row] = await db
    .insert(aiAccounts)
    .values({
      provider: "chatgpt",
      gatewayRef: `test-${hex(16)}`,
      label: "Test",
      ...over,
    })
    .returning({ id: aiAccounts.id })
  created.push(row!.id)
  return row!.id
}

describe("chatgptRowState (pure)", () => {
  const now = new Date("2026-06-01T00:00:00Z")
  it("maps the pool status", () => {
    expect(
      chatgptRowState(poolAccount({ status: "disabled" }), undefined, now)
        .status
    ).toBe("disabled")
    expect(
      chatgptRowState(poolAccount({ status: "abnormal" }), undefined, now)
        .status
    ).toBe("auth_failed")
    const reset = "2026-06-01T05:00:00.000Z"
    const lim = chatgptRowState(
      poolAccount({
        status: "limited",
        imageQuota: { state: "exhausted", remaining: 0, resetAt: reset },
      }),
      undefined,
      now
    )
    expect(lim.status).toBe("usage_limited")
    expect(lim.limitedUntil?.toISOString()).toBe(reset)
    const noReset = chatgptRowState(
      poolAccount({ status: "limited" }),
      undefined,
      now
    )
    expect(noReset.limitedUntil?.getTime()).toBe(
      now.getTime() + DEFAULT_LIMIT_MINUTES * 60_000
    )
  })

  it("keeps a running app-side limit while the pool says normal", () => {
    const until = new Date(now.getTime() + 600_000)
    const st = chatgptRowState(
      poolAccount(),
      {
        id: "x",
        gatewayRef: "r",
        label: "l",
        status: "usage_limited",
        limitedUntil: until,
      },
      now
    )
    expect(st).toEqual({
      status: "usage_limited",
      limitedUntil: until,
      lastError: null,
    })
    const expired = chatgptRowState(
      poolAccount(),
      {
        id: "x",
        gatewayRef: "r",
        label: "l",
        status: "usage_limited",
        limitedUntil: new Date(now.getTime() - 1),
      },
      now
    )
    expect(expired.status).toBe("active")
  })
})

describe.skipIf(!isTestDbReady())("ai-accounts service (DB)", () => {
  afterAll(async () => {
    if (created.length)
      await db.delete(aiAccounts).where(inArray(aiAccounts.id, created))
  })

  it("applyChatgptPool upserts, keeps app fields, deletes accounts that left the pool", async () => {
    await inRollback(async (tx) => {
      const a = poolAccount()
      const b = poolAccount({ emailHint: "" })
      const r1 = await applyChatgptPool([a, b], tx)
      expect(r1.inserted).toBe(2)
      const rows = await tx
        .select()
        .from(aiAccounts)
        .where(inArray(aiAccounts.gatewayRef, [a.id, b.id]))
      const rowB = rows.find((r) => r.gatewayRef === b.id)!
      expect(rowB.label).toBe(`ChatGPT ${b.id.slice(-4)}`)
      expect(rows.find((r) => r.gatewayRef === a.id)!.autoRenew).toBe(true)

      // admin settings survive a sync; auto label becomes the e-mail hint
      await tx
        .update(aiAccounts)
        .set({ priority: 5, enabled: false, label: "Mine" })
        .where(eq(aiAccounts.gatewayRef, a.id))
      const r2 = await applyChatgptPool(
        [
          { ...a, status: "abnormal", statusReason: "Phiên hết hạn" },
          { ...b, emailHint: "n***@example.com" },
        ],
        tx
      )
      expect(r2.updated).toBe(2)
      const [rowA] = await tx
        .select()
        .from(aiAccounts)
        .where(eq(aiAccounts.gatewayRef, a.id))
      expect(rowA).toMatchObject({
        priority: 5,
        enabled: false,
        label: "Mine",
        status: "auth_failed",
        lastError: "Phiên hết hạn",
      })
      const [rowB2] = await tx
        .select()
        .from(aiAccounts)
        .where(eq(aiAccounts.gatewayRef, b.id))
      expect(rowB2!.label).toBe("n***@example.com")

      const r3 = await applyChatgptPool([a], tx)
      expect(r3.deleted).toBeGreaterThanOrEqual(1)
      const left = await tx
        .select({ ref: aiAccounts.gatewayRef })
        .from(aiAccounts)
        .where(eq(aiAccounts.provider, "chatgpt"))
      expect(left.map((r) => r.ref)).toEqual([a.id])
    })
  })

  it("applyGeminiAccounts: ready -> active, error -> auth_failed, disabled -> disabled, starting untouched, gone -> deleted", async () => {
    await inRollback(async (tx) => {
      const ok = geminiAccount({ label: "Shop 1" })
      const bad = geminiAccount({
        ready: false,
        status: "error",
        lastError: "Cookie Gemini không hợp lệ",
      })
      const off = geminiAccount({
        enabled: false,
        ready: false,
        status: "disabled",
      })
      const boot = geminiAccount({ ready: false, status: "starting" })
      // a row of the old one-container-per-account setup (gateway_ref = instance name)
      await tx.insert(aiAccounts).values({
        provider: "gemini",
        gatewayRef: `gem-${hex(8)}`,
        label: "old",
      })
      const r = await applyGeminiAccounts([ok, bad, off, boot], tx)
      expect(r.inserted).toBe(4)
      expect(r.deleted).toBeGreaterThanOrEqual(1)
      const get = async (ref: string) =>
        (
          await tx
            .select()
            .from(aiAccounts)
            .where(eq(aiAccounts.gatewayRef, ref))
        )[0]
      expect(await get(ok.id)).toMatchObject({
        status: "active",
        label: "Shop 1",
        emailHint: "g.a0…abcd",
      })
      expect(await get(bad.id)).toMatchObject({ status: "auth_failed" })
      expect((await get(bad.id))!.lastError).toContain("Cookie")
      expect((await get(off.id))!.status).toBe("disabled")
      expect((await get(boot.id))!.status).toBe("active") // default, nothing known yet

      // label set in the app is kept; account removed from the gateway -> row deleted
      await tx
        .update(aiAccounts)
        .set({ label: "Renamed" })
        .where(eq(aiAccounts.gatewayRef, ok.id))
      await applyGeminiAccounts([{ ...ok, label: "Gateway name" }], tx)
      expect((await get(ok.id))!.label).toBe("Renamed")
      expect(await get(bad.id)).toBeUndefined()

      // prune: false only upserts
      const extra = geminiAccount()
      const r2 = await applyGeminiAccounts([extra], tx, new Date(), {
        prune: false,
      })
      expect(r2).toEqual({ inserted: 1, updated: 0, deleted: 0 })
      expect(await get(ok.id)).toBeDefined()
    })
  })

  it("markAccountStatus sets / clears limits and redacts the error", async () => {
    const id = await insertRow()
    expect(
      await markAccountStatus(id, "usage_limited", {
        lastError: `limit eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sigsig ${"q".repeat(50)}`,
      })
    ).toBe(true)
    let row = (await getAiAccount(id))!
    expect(row.status).toBe("usage_limited")
    const until = Date.parse(row.limitedUntil!)
    expect(until).toBeGreaterThan(
      Date.now() + (DEFAULT_LIMIT_MINUTES - 1) * 60_000
    )
    expect(row.lastError).not.toContain("eyJzdWIiOiIxIn0")
    expect(row.lastError).not.toContain("q".repeat(50))

    const explicit = new Date(Date.now() + 5 * 60_000)
    await markAccountStatus(id, "usage_limited", { limitedUntil: explicit })
    row = (await getAiAccount(id))!
    expect(Date.parse(row.limitedUntil!)).toBe(explicit.getTime())

    await markAccountStatus(id, "active")
    row = (await getAiAccount(id))!
    expect(row).toMatchObject({
      status: "active",
      limitedUntil: null,
      lastError: null,
    })

    expect(
      await markAccountStatus("00000000-0000-7000-8000-00000000dead", "active")
    ).toBe(false)
  })

  it("incrementImagesToday counts and rolls over at local midnight", async () => {
    const id = await insertRow({ imagesToday: 0 })
    expect(await incrementImagesToday(id)).toBe(1)
    expect(await incrementImagesToday(id)).toBe(2)
    expect((await getAiAccount(id))!.imagesToday).toBe(2)

    // yesterday's count is read as 0 and restarts at 1
    await db
      .update(aiAccounts)
      .set({ imagesToday: 7, updatedAt: new Date(Date.now() - 36 * 3_600_000) })
      .where(eq(aiAccounts.id, id))
    expect((await getAiAccount(id))!.imagesToday).toBe(0)
    expect(await incrementImagesToday(id)).toBe(1)
  })

  it("reactivateExpiredLimits + listUsableAccounts", async () => {
    const ref = `test-${hex(16)}`
    const expired = await insertRow({
      gatewayRef: ref,
      status: "usage_limited",
      limitedUntil: new Date(Date.now() - 1000),
      priority: 1,
    })
    const running = await insertRow({
      status: "usage_limited",
      limitedUntil: new Date(Date.now() + 600_000),
    })
    const off = await insertRow({ enabled: false })
    expect(await reactivateExpiredLimits()).toBeGreaterThanOrEqual(1)
    expect((await getAiAccount(expired))!.status).toBe("active")
    expect((await getAiAccount(running))!.status).toBe("usage_limited")

    const usable = (await listUsableAccounts("chatgpt")).map((a) => a.id)
    expect(usable).toContain(expired)
    expect(usable).not.toContain(running)
    expect(usable).not.toContain(off)
  })

  it("coolDownAccounts: short pause of active rows; longer limits, auth problems and disabled rows are kept", async () => {
    const until = new Date(Date.now() + 3 * 60_000)
    const active = await insertRow({ provider: "gemini" })
    const shorter = await insertRow({
      provider: "gemini",
      status: "usage_limited",
      limitedUntil: new Date(Date.now() + 60_000),
    })
    const longerUntil = new Date(Date.now() + 3600_000)
    const longer = await insertRow({
      provider: "gemini",
      status: "usage_limited",
      limitedUntil: longerUntil,
    })
    const auth = await insertRow({ provider: "gemini", status: "auth_failed" })
    const off = await insertRow({ provider: "gemini", enabled: false })
    expect(
      await coolDownAccounts(
        { ids: [active, shorter, longer, auth, off] },
        until,
        "gateway down"
      )
    ).toBe(2)
    for (const id of [active, shorter]) {
      const row = (await getAiAccount(id))!
      expect(row.status).toBe("usage_limited")
      expect(Date.parse(row.limitedUntil!)).toBe(until.getTime())
      expect(row.lastError).toBe("gateway down")
    }
    expect(Date.parse((await getAiAccount(longer))!.limitedUntil!)).toBe(
      longerUntil.getTime()
    )
    expect((await getAiAccount(auth))!.status).toBe("auth_failed")
    expect((await getAiAccount(off))!.status).toBe("active")
    expect(await coolDownAccounts({ ids: [] }, until, null)).toBe(0)
  })

  it("coolDownAccounts by provider pauses every usable row of that provider only (rolled back)", async () => {
    const gpt = await insertRow({ provider: "chatgpt" })
    const gem = await insertRow({ provider: "gemini" })
    await inRollback(async (tx) => {
      const until = new Date(Date.now() + 2 * 60_000)
      expect(
        await coolDownAccounts({ provider: "chatgpt" }, until, null, tx)
      ).toBeGreaterThanOrEqual(1)
      const rows = await tx
        .select({ id: aiAccounts.id, status: aiAccounts.status })
        .from(aiAccounts)
        .where(inArray(aiAccounts.id, [gpt, gem]))
      const byId = Object.fromEntries(rows.map((r) => [r.id, r.status]))
      expect(byId[gpt]).toBe("usage_limited")
      expect(byId[gem]).toBe("active")
    })
  })
})
