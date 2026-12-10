// reaper: items abandoned in generating / processing (dead worker) and queued items without a pg-boss job are
// recovered; cancelled / deleted batches and exhausted attempts are respected; a failed re-send never hangs the item.
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { createBatchSchema } from "@/lib/schemas/generation"
import { db } from "@/server/db"
import { generationBatches, generationItems } from "@/server/db/schema"
import { isTestDbReady } from "@/server/db/test-utils"

import { cancelBatch } from "./batch-control"
import { createBatch, type BatchActor } from "./batch-service"
import type { GenerateItemJobData } from "./enqueue"
import {
  pendingJobItemIds,
  QUEUED_ORPHAN_AFTER_MS,
  reapGenerationItems,
  type ReaperDeps,
} from "./reaper"
import { HEARTBEAT_STALE_MS } from "./liveness"
import { MAX_ATTEMPTS, STALE_AFTER_MS } from "./runner"
import { generationFixtures } from "./test-helpers"

const hasDb = isTestDbReady()
const fx = generationFixtures("reap")

describe.skipIf(!hasDb)("reapGenerationItems (DB)", () => {
  let staff: BatchActor
  const sent: GenerateItemJobData[] = []
  let pending = new Set<string>()
  let failFor = new Set<string>()
  const deps: ReaperDeps = {
    enqueue: async (data) => {
      if (failFor.has(data.itemId)) throw new Error("pg-boss down")
      sent.push(data)
    },
    pendingJobItemIds: async () => pending,
    now: () => new Date(),
  }

  beforeAll(async () => {
    await fx.setup()
    staff = await fx.user("staff")
  })
  afterAll(async () => {
    if (hasDb) await fx.cleanup()
  })

  async function batch(count = 1) {
    const tpl = await fx.template("feedback", ["a", "b"])
    const src = await fx.photo(staff.id)
    return createBatch(
      createBatchSchema.parse({
        mode: "feedback",
        templateId: tpl.id,
        count,
        aspect: "1:1",
        providerPref: "gemini",
        sourceAssetId: src.id,
      }),
      staff
    )
  }
  const item = async (id: string) =>
    (
      await db.select().from(generationItems).where(eq(generationItems.id, id))
    )[0]!
  const setItem = (
    id: string,
    v: Partial<typeof generationItems.$inferInsert>
  ) => db.update(generationItems).set(v).where(eq(generationItems.id, id))
  const longAgo = () => new Date(Date.now() - STALE_AFTER_MS - 60_000)
  const reset = () => {
    sent.length = 0
    pending = new Set()
    failFor = new Set()
  }

  it("abandoned generating / processing items go back to the queue with a new job", async () => {
    reset()
    const b = await batch(2)
    const [a, p] = b.itemIds as [string, string]
    await setItem(a, {
      status: "generating",
      startedAt: longAgo(),
      attempts: 1,
    })
    await setItem(p, {
      status: "processing",
      startedAt: longAgo(),
      attempts: 2,
    })
    const res = await reapGenerationItems(deps)
    expect(res.requeued).toBeGreaterThanOrEqual(2)
    for (const id of [a, p]) {
      expect(await item(id)).toMatchObject({
        status: "queued",
        startedAt: null,
        errorCode: null,
      })
      expect(sent.map((s) => s.itemId)).toContain(id)
    }
    // attempts are kept (a crash may be caused by the item itself)
    expect((await item(a)).attempts).toBe(1)
    const [row] = await db
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.id, b.batchId))
    expect(row!.status).toBe("queued")
  })

  it("a running item that is not stale yet is left alone", async () => {
    reset()
    const b = await batch()
    const id = b.itemIds[0]!
    await setItem(id, { status: "generating", startedAt: new Date() })
    await reapGenerationItems(deps)
    expect((await item(id)).status).toBe("generating")
    expect(sent.map((s) => s.itemId)).not.toContain(id)
  })

  it("a recent item whose heartbeat stopped (worker restarted) is re-queued; a live one is not", async () => {
    reset()
    const b = await batch(2)
    const [dead, alive] = b.itemIds as [string, string]
    const threeMinAgo = new Date(Date.now() - HEARTBEAT_STALE_MS - 60_000)
    await setItem(dead, {
      status: "generating",
      startedAt: threeMinAgo,
      heartbeatAt: threeMinAgo,
      attempts: 1,
    })
    await setItem(alive, {
      status: "processing",
      startedAt: threeMinAgo,
      heartbeatAt: new Date(),
      attempts: 1,
    })
    await reapGenerationItems(deps)
    expect(await item(dead)).toMatchObject({
      status: "queued",
      startedAt: null,
      heartbeatAt: null,
    })
    expect(sent.map((s) => s.itemId)).toContain(dead)
    expect((await item(alive)).status).toBe("processing")
    expect(sent.map((s) => s.itemId)).not.toContain(alive)
  })

  it("past MAX_ATTEMPTS the abandoned item fails; in a cancelled batch it is cancelled", async () => {
    reset()
    const tired = await batch()
    await setItem(tired.itemIds[0]!, {
      status: "generating",
      startedAt: longAgo(),
      attempts: MAX_ATTEMPTS,
    })
    const cancelled = await batch(2)
    await setItem(cancelled.itemIds[0]!, {
      status: "generating",
      startedAt: longAgo(),
    })
    await cancelBatch(cancelled.batchId, staff)
    await reapGenerationItems(deps)
    expect(await item(tired.itemIds[0]!)).toMatchObject({
      status: "failed",
      errorCode: "too_many_attempts",
    })
    expect((await item(cancelled.itemIds[0]!)).status).toBe("cancelled")
    const sentIds = sent.map((s) => s.itemId)
    expect(sentIds).not.toContain(tired.itemIds[0])
    expect(sentIds).not.toContain(cancelled.itemIds[0])
    const [row] = await db
      .select()
      .from(generationBatches)
      .where(eq(generationBatches.id, cancelled.batchId))
    expect(row!.status).toBe("cancelled")
  })

  it("old queued items without a pending job get one; those with a job or too recent do not", async () => {
    reset()
    const b = await batch(3)
    const [orphan, withJob, fresh] = b.itemIds as [string, string, string]
    const old = new Date(Date.now() - QUEUED_ORPHAN_AFTER_MS - 60_000)
    await setItem(orphan, { queuedAt: old })
    await setItem(withJob, { queuedAt: old })
    pending = new Set([withJob])
    const res = await reapGenerationItems(deps)
    const sentIds = sent.map((s) => s.itemId)
    expect(sentIds).toContain(orphan)
    expect(sentIds).not.toContain(withJob)
    expect(sentIds).not.toContain(fresh)
    expect(res.reenqueued).toBeGreaterThanOrEqual(1)
    expect((await item(orphan)).status).toBe("queued")
  })

  it("pg-boss job table unknown: queued items are not touched", async () => {
    reset()
    const b = await batch()
    await setItem(b.itemIds[0]!, {
      queuedAt: new Date(Date.now() - QUEUED_ORPHAN_AFTER_MS - 60_000),
    })
    await reapGenerationItems({ ...deps, pendingJobItemIds: async () => null })
    expect(sent.map((s) => s.itemId)).not.toContain(b.itemIds[0])
  })

  it("a recovered item whose job cannot be sent is failed (enqueue_failed), never left hanging", async () => {
    reset()
    const b = await batch()
    const id = b.itemIds[0]!
    await setItem(id, { status: "generating", startedAt: longAgo() })
    failFor = new Set([id])
    await reapGenerationItems(deps)
    expect(await item(id)).toMatchObject({
      status: "failed",
      errorCode: "enqueue_failed",
    })
  })

  it("pendingJobItemIds: null when pg-boss is not installed, else a set", async () => {
    const r = await pendingJobItemIds(["00000000-0000-4000-8000-000000000000"])
    expect(r === null || r instanceof Set).toBe(true)
    expect(await pendingJobItemIds([])).toEqual(new Set())
  })
})
