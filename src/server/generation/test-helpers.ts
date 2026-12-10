// Fixtures for the generation DB tests (batch-service, batch-control, runner). Test-only: imported from *.test.ts.
import { randomUUID } from "node:crypto"
import { mkdtemp, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { inArray } from "drizzle-orm"

import { db } from "@/server/db"
import {
  aiAccounts,
  backgroundImages,
  backgrounds,
  characters,
  generationBatches,
  logoPresets,
  promptTemplates,
  user,
} from "@/server/db/schema"
import { resetEnvCacheForTests } from "@/server/env"
import { rgbaToPng, solidJpeg } from "@/server/image/test-utils"
import { setJobSender } from "@/server/jobs/boss"
import { saveAsset } from "@/server/storage/media-store"

import type { BatchActor } from "./batch-service"

export interface SentJob {
  name: string
  data: Record<string, unknown>
  startAfter?: unknown
}

/** Per-file fixture registry: everything created is removed by cleanup(). */
export function generationFixtures(prefix: string) {
  const tag = `${prefix}-${randomUUID().slice(0, 8)}`
  const created = {
    users: [] as string[],
    accounts: [] as string[],
    templates: [] as string[],
    characters: [] as string[],
    logos: [] as string[],
  }
  const sent: SentJob[] = []
  let mediaRoot = ""
  const prevMedia = process.env.MEDIA_DIR
  const prevFake = process.env.GATEWAY_FAKE

  return {
    tag,
    sent,
    async setup() {
      mediaRoot = await mkdtemp(path.join(os.tmpdir(), `gen-image-${prefix}-`))
      process.env.MEDIA_DIR = mediaRoot
      process.env.GATEWAY_FAKE = "1"
      resetEnvCacheForTests()
      setJobSender(async (name, data, options) => {
        sent.push({
          name,
          data: data as Record<string, unknown>,
          startAfter: options?.startAfter,
        })
        return randomUUID()
      })
    },
    async cleanup() {
      setJobSender(null)
      if (created.users.length)
        await db
          .delete(generationBatches)
          .where(inArray(generationBatches.ownerId, created.users))
      if (created.logos.length)
        await db
          .delete(logoPresets)
          .where(inArray(logoPresets.id, created.logos))
      if (created.users.length)
        await db
          .delete(backgrounds)
          .where(inArray(backgrounds.createdBy, created.users))
      if (created.characters.length)
        await db
          .delete(characters)
          .where(inArray(characters.createdBy, created.users))
      if (created.templates.length)
        await db
          .delete(promptTemplates)
          .where(inArray(promptTemplates.id, created.templates))
      if (created.accounts.length)
        await db
          .delete(aiAccounts)
          .where(inArray(aiAccounts.id, created.accounts))
      // assets rows stay (no cascade; harmless in the test DB); their files go with the temp dir
      if (mediaRoot) await rm(mediaRoot, { recursive: true, force: true })
      if (prevMedia === undefined) delete process.env.MEDIA_DIR
      else process.env.MEDIA_DIR = prevMedia
      if (prevFake === undefined) delete process.env.GATEWAY_FAKE
      else process.env.GATEWAY_FAKE = prevFake
      resetEnvCacheForTests()
    },
    async user(role: "admin" | "staff" = "staff"): Promise<BatchActor> {
      const id = `gen-${role}-${tag}-${created.users.length}`
      await db
        .insert(user)
        .values({ id, name: id, email: `${id}@test.local`, role })
      created.users.push(id)
      return { id, email: `${id}@test.local`, role }
    },
    async photo(
      ownerId: string,
      kind: "source" | "product" | "character" | "background" = "source",
      w = 640,
      h = 800
    ) {
      return saveAsset({
        buffer: await solidJpeg(w, h),
        kind,
        mime: "image/jpeg",
        width: w,
        height: h,
        ownerId,
      })
    },
    /** white rectangle in the middle = the product */
    async mask(ownerId: string, w = 640, h = 800) {
      const raw = Buffer.alloc(w * h * 4)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4
          const inside =
            x > w / 4 && x < (3 * w) / 4 && y > h / 4 && y < (3 * h) / 4
          raw[i] = raw[i + 1] = raw[i + 2] = inside ? 255 : 0
          raw[i + 3] = 255
        }
      return saveAsset({
        buffer: await rgbaToPng(raw, w, h),
        kind: "mask",
        mime: "image/png",
        width: w,
        height: h,
        ownerId,
      })
    },
    async template(
      mode: "feedback" | "compose",
      variations: string[],
      extra: Partial<typeof promptTemplates.$inferInsert> = {}
    ) {
      const [row] = await db
        .insert(promptTemplates)
        .values({
          mode,
          name: `tpl-${tag}`,
          body: "Natural light. {{note}}",
          variations,
          ...extra,
        })
        .returning()
      created.templates.push(row!.id)
      return row!
    },
    async character(ownerId: string) {
      const asset = await this.photo(ownerId, "character", 400, 400)
      const [row] = await db
        .insert(characters)
        .values({ name: `ch-${tag}`, assetId: asset.id, createdBy: ownerId })
        .returning()
      created.characters.push(row!.id)
      return row!
    },
    async background(ownerId: string) {
      const asset = await this.photo(ownerId, "background", 600, 400)
      const [row] = await db
        .insert(backgrounds)
        .values({ name: `bg-${tag}`, assetId: asset.id, createdBy: ownerId })
        .returning()
      await db
        .insert(backgroundImages)
        .values({ backgroundId: row!.id, assetId: asset.id, position: 0 })
      return row!
    },
    async logo(ownerId: string) {
      const w = 120
      const h = 60
      const raw = Buffer.alloc(w * h * 4)
      for (let i = 0; i < raw.length; i += 4) {
        raw[i] = 237
        raw[i + 1] = 60
        raw[i + 2] = 71
        raw[i + 3] = 220
      }
      const asset = await saveAsset({
        buffer: await rgbaToPng(raw, w, h),
        kind: "logo",
        mime: "image/png",
        width: w,
        height: h,
        ownerId,
      })
      const [row] = await db
        .insert(logoPresets)
        .values({
          name: `logo-${tag}`,
          assetId: asset.id,
          cellRow: 5,
          cellCol: 5,
          opacity: 0.8,
        })
        .returning()
      created.logos.push(row!.id)
      return row!
    },
    async account(
      provider: "chatgpt" | "gemini",
      extra: Partial<typeof aiAccounts.$inferInsert> = {}
    ) {
      const [row] = await db
        .insert(aiAccounts)
        .values({
          provider,
          label: `${provider}-${tag}-${created.accounts.length}`,
          gatewayRef: `${provider}-${tag}-${created.accounts.length}`,
          ...extra,
        })
        .returning()
      created.accounts.push(row!.id)
      return row!
    },
  }
}
