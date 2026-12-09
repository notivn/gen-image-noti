// generate-item runner: account health / cancel / re-queue policies found in the review (GATEWAY_FAKE=1, real DB):
// exclude is only a preference, GATEWAY_UNAVAILABLE pauses the instance and moves on, a cancelled batch stops
// re-queues, ChatGPT pool problems never mark the app-picked row, waiting re-checks back off, a failed re-send never
// leaves the item hanging, and a final UPDATE that finds the item moved leaves no orphan asset files.
import { readdir } from "node:fs/promises"
import path from "node:path"
import { and, eq, gt } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { createBatchSchema } from "@/lib/schemas/generation"
import { db } from "@/server/db"
import {
  aiAccounts,
  assets,
  generationBatches,
  generationItems,
} from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"
import { GatewayError } from "@/server/gateways/errors"

import { cancelBatch } from "./batch-control"
import { createBatch, type BatchActor } from "./batch-service"
import type { GenerateItemJobData } from "./enqueue"
import {
  defaultRunnerDeps,
  runGenerateItem,
  WAIT_BUSY_SEC,
  WAIT_MAX_SEC,
  waitDelaySec,
  WAITING_ACCOUNT,
  type RunnerDeps,
} from "./runner"
import { closeSlotPool, pickSlot } from "./scheduler"
import { generationFixtures } from "./test-helpers"

const hasDb = isTestDbReady()

/** media files (relative paths, sorted) under `root`, temp dir excluded */
async function listFiles(root: string): Promise<string[]> {
  const out: string[] = []
  const walk = async (dir: string) => {
    for (const e of await readdir(dir, { withFileTypes: true }).catch(
      () => []
    )) {
      if (e.name === ".tmp") continue
      const abs = path.join(dir, e.name)
      if (e.isDirectory()) await walk(abs)
      else out.push(path.relative(root, abs))
    }
  }
  await walk(root)
  return out.sort()
}
const fx = generationFixtures("rec")
const ctx = { signal: new AbortController().signal, log: () => {} }

describe("waitDelaySec", () => {
  it("keeps the base delay for 5 minutes, then doubles every 5 minutes up to 5 minutes", () => {
    expect(waitDelaySec(WAIT_BUSY_SEC, 0)).toBe(WAIT_BUSY_SEC)
    expect(waitDelaySec(WAIT_BUSY_SEC, 5 * 60_000)).toBe(WAIT_BUSY_SEC)
    expect(waitDelaySec(WAIT_BUSY_SEC, 10 * 60_000)).toBe(30)
    expect(waitDelaySec(WAIT_BUSY_SEC, 15 * 60_000)).toBe(60)
    expect(waitDelaySec(WAIT_BUSY_SEC, 24 * 60 * 60_000)).toBe(WAIT_MAX_SEC)
  })
})

describe.skipIf(!hasDb)("runner recovery policies (DB, GATEWAY_FAKE=1)", () => {
  let staff: BatchActor
  let g1: string
  let g2: string
  let gpt: string
  let only: string[] = []
  const sent: { data: GenerateItemJobData; after?: number }[] = []
  let gen: RunnerDeps["generateImage"] = defaultRunnerDeps.generateImage
  let enqueueError: Error | null = null
  let syncRequests = 0
  const providerPauses: { provider: string; seconds: number }[] = []
  let clock: Date | null = null

  const deps: RunnerDeps = {
    ...defaultRunnerDeps,
    generateImage: (i) => gen(i),
    pickSlot: (pref, opts) => pickSlot(pref, { ...opts, onlyAccountIds: only }),
    enqueue: async (data, after) => {
      if (enqueueError) throw enqueueError
      sent.push({ data, after })
    },
    now: () => clock ?? new Date(),
    syncAccounts: () => {
      syncRequests++
    },
    coolDownProvider: async (provider, seconds) => {
      providerPauses.push({ provider, seconds })
    },
  }

  beforeAll(async () => {
    await fx.setup()
    staff = await fx.user("staff")
    g1 = (await fx.account("gemini", { priority: 0 })).id
    g2 = (await fx.account("gemini", { priority: 1 })).id
    gpt = (await fx.account("chatgpt")).id
  })
  afterAll(async () => {
    await closeSlotPool()
    if (hasDb) await fx.cleanup()
  })

  async function batch(provider: "gemini" | "chatgpt", count = 1) {
    const tpl = await fx.template("feedback", ["a", "b"])
    const src = await fx.photo(staff.id)
    return createBatch(
      createBatchSchema.parse({
        mode: "feedback",
        templateId: tpl.id,
        count,
        aspect: "1:1",
        providerPref: provider,
        sourceAssetId: src.id,
      }),
      staff
    )
  }
  const item = async (id: string) =>
    (
      await db.select().from(generationItems).where(eq(generationItems.id, id))
    )[0]!
  const account = async (id: string) =>
    (await db.select().from(aiAccounts).where(eq(aiAccounts.id, id)))[0]!
  const restore = (id: string) =>
    db
      .update(aiAccounts)
      .set({ status: "active", limitedUntil: null, lastError: null })
      .where(eq(aiAccounts.id, id))
  const reset = () => {
    sent.length = 0
    providerPauses.length = 0
    syncRequests = 0
    enqueueError = null
    clock = null
    gen = defaultRunnerDeps.generateImage
  }

  it("exclude is a preference: once the limit is over, the only account is used again (no endless wait)", async () => {
    reset()
    only = [g1]
    const b = await batch("gemini")
    gen = async () => {
      throw new GatewayError({
        code: "usage_limit",
        provider: "gemini",
        retryAfterSec: 1,
      })
    }
    expect(
      (await runGenerateItem({ itemId: b.itemIds[0]! }, ctx, deps)).result
    ).toBe("requeued")
    const next = sent.at(-1)!.data
    expect(next.exclude).toContain(g1)
    await restore(g1)
    gen = defaultRunnerDeps.generateImage
    expect(await runGenerateItem(next, ctx, deps)).toMatchObject({
      result: "done",
    })
  })

  it("waiting drops the exclude list and remembers when the wait started", async () => {
    reset()
    only = []
    const b = await batch("gemini")
    clock = new Date()
    expect(
      (
        await runGenerateItem(
          { itemId: b.itemIds[0]!, exclude: [g1], retry: 1 },
          ctx,
          deps
        )
      ).result
    ).toBe("waiting")
    expect(sent.at(-1)!.data).toEqual({
      itemId: b.itemIds[0],
      retry: 1,
      waitSince: clock.getTime(),
    })
    expect(sent.at(-1)!.after).toBe(WAIT_BUSY_SEC)
    // 20 minutes later the re-check is much slower
    const later = sent.at(-1)!.data
    clock = new Date(clock.getTime() + 20 * 60_000)
    await runGenerateItem(later, ctx, deps)
    expect(sent.at(-1)!.after).toBeGreaterThan(60)
    expect(sent.at(-1)!.data.waitSince).toBe(later.waitSince)
  })

  it("waiting: a re-send that throws fails the item (enqueue_failed) instead of leaving it queued without a job", async () => {
    reset()
    only = []
    const b = await batch("gemini")
    enqueueError = new Error("pg-boss down")
    expect(
      await runGenerateItem({ itemId: b.itemIds[0]! }, ctx, deps)
    ).toMatchObject({ result: "failed", code: "enqueue_failed" })
    expect(await item(b.itemIds[0]!)).toMatchObject({
      status: "failed",
      errorCode: "enqueue_failed",
    })
  })

  it("GATEWAY_UNAVAILABLE: the dead instance is paused, the item moves to the healthy one, the hop is not an attempt", async () => {
    reset()
    only = [g1, g2]
    const used: string[] = []
    gen = async (input) => {
      used.push(input.account.id)
      if (input.account.id === g1)
        throw new GatewayError({
          code: "GATEWAY_UNAVAILABLE",
          provider: "gemini",
        })
      return defaultRunnerDeps.generateImage(input)
    }
    const b = await batch("gemini")
    const r1 = await runGenerateItem({ itemId: b.itemIds[0]! }, ctx, deps)
    expect(r1.result).toBe("requeued")
    expect(await item(b.itemIds[0]!)).toMatchObject({
      status: "queued",
      attempts: 0,
      errorCode: WAITING_ACCOUNT,
    })
    const paused = await account(g1)
    expect(paused.status).toBe("usage_limited")
    expect(paused.limitedUntil!.getTime()).toBeGreaterThan(Date.now())
    expect(paused.limitedUntil!.getTime()).toBeLessThan(
      Date.now() + 10 * 60_000
    )
    // a fresh item (no exclude) does not pick the paused instance either
    const r2 = await runGenerateItem(sent.at(-1)!.data, ctx, deps)
    expect(r2).toMatchObject({ result: "done" })
    expect(used).toEqual([g1, g2])
    expect((await item(b.itemIds[0]!)).attempts).toBe(1)
    await restore(g1)
  })

  it("cancel while generating + transient error: the item is cancelled, not re-queued", async () => {
    reset()
    only = [g1]
    const b = await batch("gemini", 2)
    gen = async () => {
      await cancelBatch(b.batchId, staff)
      throw new GatewayError({ code: "timeout", provider: "gemini" })
    }
    expect(
      await runGenerateItem({ itemId: b.itemIds[0]! }, ctx, deps)
    ).toMatchObject({ result: "skipped", reason: "cancelled" })
    expect((await item(b.itemIds[0]!)).status).toBe("cancelled")
    expect((await item(b.itemIds[1]!)).status).toBe("cancelled")
    expect(sent).toHaveLength(0)
    const [row] = await db
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.id, b.batchId))
    expect(row!.status).toBe("cancelled")
    expect(row!.cancelRequestedAt).not.toBeNull()
  })

  it("cancel with every item running: an abandoned item of the batch is cancelled by its next job", async () => {
    reset()
    only = [g1]
    const b = await batch("gemini")
    await db
      .update(generationItems)
      .set({
        status: "generating",
        startedAt: new Date(Date.now() - 60 * 60_000),
      })
      .where(eq(generationItems.id, b.itemIds[0]!))
    await cancelBatch(b.batchId, staff)
    expect(
      await runGenerateItem({ itemId: b.itemIds[0]! }, ctx, deps)
    ).toMatchObject({ result: "skipped", reason: "cancelled" })
    expect((await item(b.itemIds[0]!)).status).toBe("cancelled")
  })

  it("ChatGPT usage_limit: the app row is not marked, a sync is requested; an exhausted pool pauses the provider", async () => {
    reset()
    only = [gpt]
    const b = await batch("chatgpt")
    gen = async () => {
      throw new GatewayError({ code: "usage_limit", provider: "chatgpt" })
    }
    expect(
      (await runGenerateItem({ itemId: b.itemIds[0]! }, ctx, deps)).result
    ).toBe("requeued")
    expect((await account(gpt)).status).toBe("active")
    expect(syncRequests).toBe(1)
    expect(providerPauses).toEqual([])

    gen = async () => {
      throw new GatewayError({
        code: "usage_limit",
        provider: "chatgpt",
        upstreamCode: "no_available_account",
      })
    }
    expect((await runGenerateItem(sent.at(-1)!.data, ctx, deps)).result).toBe(
      "requeued"
    )
    expect((await account(gpt)).status).toBe("active")
    expect(providerPauses).toHaveLength(1)
    expect(providerPauses[0]!.provider).toBe("chatgpt")
    expect(providerPauses[0]!.seconds).toBeLessThanOrEqual(5 * 60)
  })

  it("final UPDATE finding the item moved (reaper re-queued it): no orphan asset rows or files", async () => {
    reset()
    only = [g1]
    const b = await batch("gemini")
    const startedAt = new Date()
    const filesBefore = await listFiles(process.env.MEDIA_DIR!)
    gen = async (input) => {
      const out = await defaultRunnerDeps.generateImage(input)
      // the reaper took the item back while the gateway was answering
      await db
        .update(generationItems)
        .set({ status: "queued", startedAt: null })
        .where(eq(generationItems.id, b.itemIds[0]!))
      return out
    }
    expect(
      await runGenerateItem({ itemId: b.itemIds[0]! }, ctx, deps)
    ).toMatchObject({ result: "skipped", reason: "state_changed" })
    const created = await db
      .select({ id: assets.id })
      .from(assets)
      .where(
        and(
          eq(assets.ownerId, staff.id),
          gt(assets.createdAt, startedAt),
          eq(assets.kind, "output")
        )
      )
    expect(created).toEqual([])
    // the files written inside the rolled-back transaction are gone too
    expect(await listFiles(process.env.MEDIA_DIR!)).toEqual(filesBefore)
    expect((await item(b.itemIds[0]!)).status).toBe("queued")
  })
})
