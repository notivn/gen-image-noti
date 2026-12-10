// Test fixtures for the library tests (not imported by app code): users, batches, items with real generated files
// (fake render -> image pipeline -> media store, like the worker does) and logo presets.
import { randomUUID } from "node:crypto"
import { inArray } from "drizzle-orm"

import { db } from "@/server/db"
import type { ItemStatus } from "@/server/db/enums"
import {
  generationBatches,
  generationItems,
  logoPresets,
  user,
} from "@/server/db/schema"
import { renderFakeImage } from "@/server/image/fake-render"
import { processGeneratedImage } from "@/server/image/pipeline"
import { saveAsset } from "@/server/storage/media-store"

export interface FixtureUser {
  id: string
  role: "admin" | "staff"
  email: string
}

export async function makeUsers(
  tag: string,
  roles: ("admin" | "staff")[]
): Promise<FixtureUser[]> {
  const users = roles.map((role, i) => ({
    id: `lib-${tag}-${i}`,
    role,
    email: `lib-${tag}-${i}@test.local`,
  }))
  await db
    .insert(user)
    .values(
      users.map((u) => ({ id: u.id, name: u.id, email: u.email, role: u.role }))
    )
  return users
}

export async function removeUsers(ids: string[]) {
  await db
    .delete(generationBatches)
    .where(inArray(generationBatches.ownerId, ids))
  await db.delete(user).where(inArray(user.id, ids))
}

/** Files of one finished image, produced by the real pipeline from a fake render. */
export async function makeOutputFiles(
  ownerId: string,
  opts: { seed: number; sequence: number; batchSeed?: number; size?: number }
) {
  const size = opts.size ?? 256
  const raw = await renderFakeImage({
    prompt: `fixture ${opts.seed}`,
    provider: "chatgpt",
    width: size,
    height: size,
    seed: opts.seed,
  })
  const out = await processGeneratedImage({
    raw,
    provider: "chatgpt",
    watermarkRemoval: false,
    synthidRemoval: false,
    exif: { daysBack: 30, seed: opts.batchSeed ?? 42, sequence: opts.sequence },
  })
  const master = await saveAsset({
    buffer: out.master.buffer,
    kind: "master",
    mime: "image/png",
    width: out.master.width,
    height: out.master.height,
    ownerId,
  })
  const output = await saveAsset({
    buffer: out.jpg.buffer,
    kind: "output",
    mime: "image/jpeg",
    width: out.master.width,
    height: out.master.height,
    ownerId,
    downloadName: out.jpg.fileName,
  })
  const thumb = await saveAsset({
    buffer: out.thumb.buffer,
    kind: "thumb",
    mime: "image/webp",
    ownerId,
  })
  return { master, output, thumb, exif: out.exif, fileName: out.jpg.fileName }
}

export interface FixtureItem {
  status: ItemStatus
  errorCode?: string
  errorMessage?: string
  /** done items get real files unless false */
  files?: boolean
}

export async function makeBatch(
  ownerId: string,
  items: FixtureItem[],
  extra: Partial<typeof generationBatches.$inferInsert> = {}
) {
  const done = items.filter((i) => i.status === "done").length
  const failed = items.filter((i) => i.status === "failed").length
  const terminal = items.every((i) =>
    ["done", "failed", "cancelled"].includes(i.status)
  )
  const [batch] = await db
    .insert(generationBatches)
    .values({
      mode: "feedback",
      ownerId,
      count: items.length,
      doneCount: done,
      failedCount: failed,
      status: !terminal
        ? "running"
        : failed === items.length
          ? "failed"
          : failed > 0
            ? "partial"
            : "done",
      userNote: `fixture-${randomUUID().slice(0, 6)}`,
      ...extra,
    })
    .returning()
  const itemIds: string[] = []
  for (const [idx, it] of items.entries()) {
    const files =
      it.status === "done" && it.files !== false
        ? await makeOutputFiles(ownerId, { seed: idx + 1, sequence: idx })
        : null
    const [row] = await db
      .insert(generationItems)
      .values({
        batchId: batch!.id,
        idx,
        status: it.status,
        provider: "chatgpt",
        errorCode: it.errorCode ?? null,
        errorMessage: it.errorMessage ?? null,
        masterAssetId: files?.master.id ?? null,
        outputAssetId: files?.output.id ?? null,
        thumbAssetId: files?.thumb.id ?? null,
        exif: files ? (files.exif as unknown as Record<string, unknown>) : null,
        finishedAt: it.status === "done" ? new Date() : null,
      })
      .returning({ id: generationItems.id })
    itemIds.push(row!.id)
  }
  return { batch: batch!, itemIds }
}

/** A logo preset with a small PNG logo (2:1). */
export async function makeLogoPreset(
  createdBy: string,
  extra: Partial<typeof logoPresets.$inferInsert> = {}
) {
  const png = await renderFakeImage({
    prompt: "logo",
    provider: "chatgpt",
    width: 80,
    height: 40,
    seed: 7,
  })
  const asset = await saveAsset({
    buffer: png,
    kind: "logo",
    mime: "image/png",
    width: 80,
    height: 40,
    ownerId: createdBy,
  })
  const [preset] = await db
    .insert(logoPresets)
    .values({
      name: `Logo test ${randomUUID().slice(0, 4)}`,
      assetId: asset.id,
      cellRow: 5,
      cellCol: 5,
      opacity: 1,
      scale: 0.8,
      padding: 0.05,
      createdBy,
      ...extra,
    })
    .returning()
  return preset!
}
