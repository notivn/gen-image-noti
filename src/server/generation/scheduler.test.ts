// scheduler: which accounts are usable, ordering, and the advisory-lock slots (Gemini 1, ChatGPT 2 per account).
import { randomUUID } from "node:crypto"
import { inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { db } from "@/server/db"
import { aiAccounts } from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"

import {
  closeSlotPool,
  listUsableAccounts,
  orderCandidates,
  pickSlot,
  providersFor,
  type Slot,
} from "./scheduler"

describe("orderCandidates", () => {
  const rows = [
    { id: "c1", provider: "chatgpt" as const, priority: 100, imagesToday: 5 },
    { id: "g1", provider: "gemini" as const, priority: 50, imagesToday: 9 },
    { id: "g2", provider: "gemini" as const, priority: 100, imagesToday: 1 },
  ]
  it("fixed provider: priority first, then load", () => {
    expect(orderCandidates(rows, "gemini").map((r) => r.id)).toEqual([
      "g1",
      "g2",
      "c1",
    ])
  })
  it("auto: load first so providers take turns", () => {
    expect(orderCandidates(rows, "auto").map((r) => r.id)).toEqual([
      "g2",
      "c1",
      "g1",
    ])
  })
  it("providersFor", () => {
    expect(providersFor("auto")).toEqual(["chatgpt", "gemini"])
    expect(providersFor("gemini")).toEqual(["gemini"])
  })
})

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 8)
const ids: Record<string, string> = {}

describe.skipIf(!hasDb)("scheduler (DB)", () => {
  beforeAll(async () => {
    const future = new Date(Date.now() + 3600_000)
    const past = new Date(Date.now() - 60_000)
    const rows = await db
      .insert(aiAccounts)
      .values([
        {
          provider: "gemini",
          label: "g-ok",
          gatewayRef: `sch-g-ok-${tag}`,
          priority: 10,
        },
        {
          provider: "gemini",
          label: "g-ok2",
          gatewayRef: `sch-g-ok2-${tag}`,
          priority: 20,
        },
        {
          provider: "chatgpt",
          label: "c-ok",
          gatewayRef: `sch-c-ok-${tag}`,
          priority: 10,
        },
        {
          provider: "gemini",
          label: "g-off",
          gatewayRef: `sch-g-off-${tag}`,
          enabled: false,
        },
        {
          provider: "gemini",
          label: "g-auth",
          gatewayRef: `sch-g-auth-${tag}`,
          status: "auth_failed",
        },
        {
          provider: "chatgpt",
          label: "c-blocked",
          gatewayRef: `sch-c-blocked-${tag}`,
          status: "blocked",
        },
        {
          provider: "chatgpt",
          label: "c-limited",
          gatewayRef: `sch-c-limited-${tag}`,
          status: "usage_limited",
          limitedUntil: future,
        },
        {
          provider: "chatgpt",
          label: "c-limit-over",
          gatewayRef: `sch-c-over-${tag}`,
          status: "usage_limited",
          limitedUntil: past,
          imagesToday: 40,
        },
      ])
      .returning({ id: aiAccounts.id, label: aiAccounts.label })
    for (const r of rows) ids[r.label] = r.id
  })

  afterAll(async () => {
    await closeSlotPool()
    if (!hasDb) return
    await db
      .delete(aiAccounts)
      .where(inArray(aiAccounts.id, Object.values(ids)))
  })

  const mine = () => Object.values(ids)

  it("lists only enabled, healthy accounts (expired usage limits count as healthy)", async () => {
    const usable = (await listUsableAccounts("auto"))
      .filter((a) => mine().includes(a.id))
      .map((a) => a.label)
      .sort()
    expect(usable).toEqual(["c-limit-over", "c-ok", "g-ok", "g-ok2"])
    const gem = (await listUsableAccounts("gemini"))
      .filter((a) => mine().includes(a.id))
      .map((a) => a.label)
    expect(gem).toEqual(["g-ok", "g-ok2"])
  })

  it("Gemini: one image per instance at a time, next instance when busy", async () => {
    const only = [ids["g-ok"]!, ids["g-ok2"]!]
    const a = await pickSlot("gemini", { onlyAccountIds: only })
    const b = await pickSlot("gemini", { onlyAccountIds: only })
    const c = await pickSlot("gemini", { onlyAccountIds: only })
    try {
      expect(a?.account.label).toBe("g-ok")
      expect(b?.account.label).toBe("g-ok2")
      expect(c).toBeNull()
      await a!.release()
      await a!.release() // idempotent
      const d = await pickSlot("gemini", { onlyAccountIds: only })
      expect(d?.account.label).toBe("g-ok")
      await d!.release()
    } finally {
      await Promise.all([a, b, c].map((s) => s?.release()))
    }
  })

  it("ChatGPT: two images per account at a time", async () => {
    const only = [ids["c-ok"]!]
    const slots: (Slot | null)[] = []
    try {
      for (let i = 0; i < 3; i++)
        slots.push(await pickSlot("chatgpt", { onlyAccountIds: only }))
      expect(slots[0]?.index).toBe(0)
      expect(slots[1]?.index).toBe(1)
      expect(slots[2]).toBeNull()
    } finally {
      await Promise.all(slots.map((s) => s?.release()))
    }
  })

  it("exclude skips an account; unusable accounts are never picked", async () => {
    const s = await pickSlot("gemini", {
      onlyAccountIds: [ids["g-ok"]!, ids["g-off"]!, ids["g-auth"]!],
      exclude: [ids["g-ok"]!],
    })
    expect(s).toBeNull()
    const limited = await pickSlot("chatgpt", {
      onlyAccountIds: [ids["c-limited"]!, ids["c-blocked"]!],
    })
    expect(limited).toBeNull()
  })

  it("auto picks the least loaded account across providers", async () => {
    const s = await pickSlot("auto", {
      onlyAccountIds: [ids["c-limit-over"]!, ids["g-ok2"]!],
    })
    try {
      expect(s?.account.label).toBe("g-ok2")
    } finally {
      await s?.release()
    }
  })
})
