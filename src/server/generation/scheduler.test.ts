// scheduler: which accounts are usable, ordering, and the advisory-lock slots (Gemini 1, ChatGPT 2 per account).
import { randomUUID } from "node:crypto"
import { inArray, sql } from "drizzle-orm"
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
  SLOT_LOCK_NAMESPACE,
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
  it("random: a shuffle of every account, whatever load or priority", () => {
    // random() = 0 always swaps with the first element: [c1, g1, g2] -> [g1, g2, c1]
    expect(orderCandidates(rows, "random", () => 0).map((r) => r.id)).toEqual([
      "g1",
      "g2",
      "c1",
    ])
    // random() close to 1 keeps the order
    expect(
      orderCandidates(rows, "random", () => 0.999).map((r) => r.id)
    ).toEqual(["c1", "g1", "g2"])
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++)
      seen.add(orderCandidates(rows, "random")[0]!.id)
    expect([...seen].sort()).toEqual(["c1", "g1", "g2"])
    expect(rows.map((r) => r.id)).toEqual(["c1", "g1", "g2"]) // input untouched
  })
  it("providersFor", () => {
    expect(providersFor("auto")).toEqual(["chatgpt", "gemini"])
    expect(providersFor("random")).toEqual(["chatgpt", "gemini"])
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
        {
          // busy YESTERDAY: the counter rolls over lazily, so it reads 0 today
          provider: "gemini",
          label: "g-yesterday",
          gatewayRef: `sch-g-yday-${tag}`,
          priority: 30,
          imagesToday: 99,
          updatedAt: new Date(Date.now() - 2 * 24 * 3600_000),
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
    expect(usable).toEqual([
      "c-limit-over",
      "c-ok",
      "g-ok",
      "g-ok2",
      "g-yesterday",
    ])
    const gem = (await listUsableAccounts("gemini"))
      .filter((a) => mine().includes(a.id))
      .map((a) => a.label)
    expect(gem).toEqual(["g-ok", "g-ok2", "g-yesterday"])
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

  it("random: one image per account (ChatGPT too), a different account for each image", async () => {
    const only = [ids["c-ok"]!, ids["g-ok"]!, ids["g-ok2"]!]
    const slots: (Slot | null)[] = []
    try {
      for (let i = 0; i < 4; i++)
        slots.push(await pickSlot("random", { onlyAccountIds: only }))
      expect(
        slots
          .slice(0, 3)
          .map((s) => s?.account.label)
          .sort()
      ).toEqual(["c-ok", "g-ok", "g-ok2"])
      expect(slots[3]).toBeNull()
      // the ChatGPT account is fully taken: a fixed-ChatGPT image cannot squeeze in next to it
      expect(
        await pickSlot("chatgpt", { onlyAccountIds: [ids["c-ok"]!] })
      ).toBeNull()
      const chat = slots.find((s) => s?.account.label === "c-ok")!
      await chat.release()
      const again = await pickSlot("random", { onlyAccountIds: only })
      expect(again?.account.label).toBe("c-ok")
      slots.push(again)
    } finally {
      await Promise.all(slots.map((s) => s?.release()))
    }
  })

  it("random skips an account already running an image of another preference", async () => {
    const only = { onlyAccountIds: [ids["c-ok"]!] }
    const first = await pickSlot("chatgpt", only)
    const busy = await pickSlot("chatgpt", only)
    try {
      expect(busy?.index).toBe(1)
      await first?.release() // slot 0 free, slot 1 still running
      expect(await pickSlot("random", only)).toBeNull()
      // the exclusive pick gave slot 0 back when slot 1 turned out busy
      const again = await pickSlot("chatgpt", only)
      expect(again?.index).toBe(0)
      await again?.release()
    } finally {
      await first?.release()
      await busy?.release()
    }
  })

  it("images_today of a row last updated on an earlier day reads 0 (lazy daily rollover)", async () => {
    const acc = (await listUsableAccounts("gemini")).find(
      (a) => a.id === ids["g-yesterday"]
    )
    expect(acc?.imagesToday).toBe(0)
    // auto spreads by load: yesterday's 99 images do not push it behind a busier account today
    const s = await pickSlot("auto", {
      onlyAccountIds: [ids["c-limit-over"]!, ids["g-yesterday"]!],
    })
    try {
      expect(s?.account.label).toBe("g-yesterday")
    } finally {
      await s?.release()
    }
  })

  it("a held slot whose connection is killed does not crash the process; release() still resolves", async () => {
    const uncaught: unknown[] = []
    const onUncaught = (e: unknown) => uncaught.push(e)
    process.on("uncaughtException", onUncaught)
    try {
      const slot = await pickSlot("gemini", { onlyAccountIds: [ids["g-ok"]!] })
      expect(slot).not.toBeNull()
      // kill exactly the backend holding this slot's advisory lock
      const key = `${ids["g-ok"]}:0`
      const killed = await db.execute<{ pid: number }>(sql`
        select pg_terminate_backend(l.pid) as ok, l.pid from pg_locks l
        where l.locktype = 'advisory' and l.classid = ${SLOT_LOCK_NAMESPACE}
          and l.objsubid = 2
          and l.objid::bigint = (hashtext(${key})::bigint & 4294967295)`)
      expect(killed.rows).toHaveLength(1)
      await new Promise((r) => setTimeout(r, 500))
      await expect(slot!.release()).resolves.toBeUndefined()
      // the slot is free again (the lock died with the connection)
      const again = await pickSlot("gemini", { onlyAccountIds: [ids["g-ok"]!] })
      expect(again).not.toBeNull()
      await again!.release()
    } finally {
      process.off("uncaughtException", onUncaught)
    }
    expect(uncaught).toEqual([])
  })
})
