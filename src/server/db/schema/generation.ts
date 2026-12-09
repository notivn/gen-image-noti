// Image generation: a batch of N items (1 item = 1 gateway request = 1 image, AGENTS.md rule 8) and the extra
// versions of an output (logo applied later). architecture.md §4-§5.
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import {
  AI_PROVIDERS,
  ASPECT_RATIOS,
  BATCH_COUNT_MAX,
  BATCH_COUNT_MIN,
  BATCH_STATUSES,
  GENERATION_MODES,
  ITEM_STATUSES,
  OUTPUT_VERSION_KINDS,
  PROVIDER_PREFS,
} from "../enums"
import {
  createdAt,
  deletedAt,
  inList,
  nullOrInList,
  pkId,
  tz,
  updatedAt,
} from "./_shared"
import { aiAccounts } from "./ai"
import { user } from "./auth"
import { assets, characters, logoPresets } from "./media"
import { promptTemplates } from "./prompts"

const countRange = (col: Parameters<typeof inList>[0]) =>
  sql`${col} between ${sql.raw(String(BATCH_COUNT_MIN))} and ${sql.raw(String(BATCH_COUNT_MAX))}`

export const generationBatches = pgTable(
  "generation_batches",
  {
    id: pkId(),
    mode: text("mode").notNull(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id),
    templateId: uuid("template_id").references(() => promptTemplates.id, {
      onDelete: "set null",
    }),
    /** "Ghi chú thêm" (feedback) */
    userNote: text("user_note"),
    /** "Mô tả ảnh tạo ra" (compose) */
    sceneText: text("scene_text"),
    count: integer("count").notNull(),
    aspect: text("aspect").notNull().default("1:1"),
    providerPref: text("provider_pref").notNull().default("auto"),
    logoPresetId: uuid("logo_preset_id").references(() => logoPresets.id, {
      onDelete: "set null",
    }),
    sourceAssetId: uuid("source_asset_id").references(() => assets.id),
    productAssetId: uuid("product_asset_id").references(() => assets.id),
    productMaskAssetId: uuid("product_mask_asset_id").references(
      () => assets.id
    ),
    characterId: uuid("character_id").references(() => characters.id, {
      onDelete: "set null",
    }),
    status: text("status").notNull().default("queued"),
    doneCount: integer("done_count").notNull().default(0),
    failedCount: integer("failed_count").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    finishedAt: tz("finished_at"),
    /**
     * last "Huỷ lô": items queued BEFORE this moment must not run again (a running item that would be re-queued after
     * the cancel is cancelled instead); items retried after it are not affected
     */
    cancelRequestedAt: tz("cancel_requested_at"),
    /** soft delete from the library (files cleaned by the media-cleanup job) */
    deletedAt: deletedAt(),
  },
  (t) => [
    check("generation_batches_mode_chk", inList(t.mode, GENERATION_MODES)),
    check("generation_batches_status_chk", inList(t.status, BATCH_STATUSES)),
    check("generation_batches_aspect_chk", inList(t.aspect, ASPECT_RATIOS)),
    check(
      "generation_batches_provider_chk",
      inList(t.providerPref, PROVIDER_PREFS)
    ),
    check("generation_batches_count_chk", countRange(t.count)),
    check(
      "generation_batches_progress_chk",
      sql`${t.doneCount} >= 0 and ${t.failedCount} >= 0 and ${t.doneCount} + ${t.failedCount} <= ${t.count}`
    ),
    index("generation_batches_owner_time_idx").on(
      t.ownerId,
      t.createdAt.desc()
    ),
    index("generation_batches_time_idx").on(t.createdAt.desc()),
    index("generation_batches_active_idx")
      .on(t.status)
      .where(sql`${t.status} in ('queued', 'running')`),
    index("generation_batches_template_idx").on(t.templateId),
    index("generation_batches_logo_idx").on(t.logoPresetId),
    index("generation_batches_character_idx").on(t.characterId),
  ]
)

export const generationItems = pgTable(
  "generation_items",
  {
    id: pkId(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => generationBatches.id, { onDelete: "cascade" }),
    /** 0..19 */
    idx: integer("idx").notNull(),
    status: text("status").notNull().default("queued"),
    variation: text("variation"),
    /** final prompt sent to the gateway (no image data) */
    promptFinal: text("prompt_final"),
    provider: text("provider"),
    aiAccountId: uuid("ai_account_id").references(() => aiAccounts.id, {
      onDelete: "set null",
    }),
    model: text("model"),
    attempts: integer("attempts").notNull().default(0),
    /** gateways/errors.ts code */
    errorCode: text("error_code"),
    /** Vietnamese, safe to show */
    errorMessage: text("error_message"),
    rawAssetId: uuid("raw_asset_id").references(() => assets.id),
    masterAssetId: uuid("master_asset_id").references(() => assets.id),
    outputAssetId: uuid("output_asset_id").references(() => assets.id),
    thumbAssetId: uuid("thumb_asset_id").references(() => assets.id),
    watermarkRemoved: boolean("watermark_removed"),
    watermarkTier: text("watermark_tier"),
    /** EXIF written into the output (make, model, date...) */
    exif: jsonb("exif").$type<Record<string, unknown>>(),
    logoPresetId: uuid("logo_preset_id").references(() => logoPresets.id, {
      onDelete: "set null",
    }),
    queuedAt: tz("queued_at").notNull().defaultNow(),
    startedAt: tz("started_at"),
    finishedAt: tz("finished_at"),
  },
  (t) => [
    check("generation_items_status_chk", inList(t.status, ITEM_STATUSES)),
    check(
      "generation_items_provider_chk",
      nullOrInList(t.provider, AI_PROVIDERS)
    ),
    check(
      "generation_items_idx_chk",
      sql`${t.idx} >= 0 and ${t.idx} < ${sql.raw(String(BATCH_COUNT_MAX))}`
    ),
    check("generation_items_attempts_chk", sql`${t.attempts} >= 0`),
    uniqueIndex("generation_items_batch_idx_uq").on(t.batchId, t.idx),
    index("generation_items_status_idx")
      .on(t.status)
      .where(sql`${t.status} in ('queued', 'generating', 'processing')`),
    index("generation_items_account_idx").on(t.aiAccountId),
    index("generation_items_output_idx").on(t.outputAssetId),
    index("generation_items_logo_idx").on(t.logoPresetId),
  ]
)

/** Extra rendered versions of an item (logo applied after generation); the plain output stays on the item. */
export const outputVersions = pgTable(
  "output_versions",
  {
    id: pkId(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => generationItems.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    /** snapshot of the preset used (cell, opacity, scale, padding, logo asset id) */
    logoConfig: jsonb("logo_config").$type<Record<string, unknown>>(),
    outputAssetId: uuid("output_asset_id")
      .notNull()
      .references(() => assets.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("output_versions_kind_chk", inList(t.kind, OUTPUT_VERSION_KINDS)),
    index("output_versions_item_idx").on(t.itemId, t.createdAt.desc()),
    index("output_versions_asset_idx").on(t.outputAssetId),
  ]
)
