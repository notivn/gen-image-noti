// Image generation: a batch of N items (1 item = 1 gateway request = 1 image, AGENTS.md rule 8) and the extra
// versions of an output (logo applied later). architecture.md §4-§5. Library organisation: a batch may carry a custom
// name, sit in one shared folder (batch_folders) and have up to 10 free-text tags (batch_tags).
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import {
  AI_PROVIDERS,
  ASPECT_RATIOS,
  BATCH_COUNT_MIN,
  BATCH_STATUSES,
  BATCH_TOTAL_MAX,
  COMPOSE_PRODUCTS_MAX,
  GENERATION_MODES,
  ITEM_STATUSES,
  OUTPUT_VERSION_KINDS,
  PRODUCT_LABEL_MAX,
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
import { assets, backgrounds, characters, logoPresets } from "./media"
import { promptTemplates } from "./prompts"

/** total images of a batch: one run is 1-20, "Tạo thêm ảnh" appends runs up to BATCH_TOTAL_MAX */
const totalRange = (col: Parameters<typeof inList>[0]) =>
  sql`${col} between ${sql.raw(String(BATCH_COUNT_MIN))} and ${sql.raw(String(BATCH_TOTAL_MAX))}`

/** Folders of the library ("Thư mục"), shared by the whole team. Names are unique case-insensitively. */
export const batchFolders = pgTable(
  "batch_folders",
  {
    id: pkId(),
    name: text("name").notNull(),
    /** creator: may rename / delete it (admins too) */
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      "batch_folders_name_chk",
      sql`char_length(${t.name}) between 1 and 60`
    ),
    uniqueIndex("batch_folders_name_uq").on(sql`lower(${t.name})`),
    index("batch_folders_created_by_idx").on(t.createdBy),
  ]
)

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
    /** custom name ("Sửa thông tin lô"); null = the template name / "Lô ảnh" */
    name: text("name"),
    /** library folder; deleting the folder leaves the batch unfiled */
    folderId: uuid("folder_id").references(() => batchFolders.id, {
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
    /** optional fixed background (both modes) */
    backgroundId: uuid("background_id").references(() => backgrounds.id, {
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
    check("generation_batches_count_chk", totalRange(t.count)),
    check(
      "generation_batches_name_chk",
      sql`${t.name} is null or char_length(${t.name}) between 1 and 120`
    ),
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
    index("generation_batches_background_idx").on(t.backgroundId),
    index("generation_batches_folder_idx").on(t.folderId),
  ]
)

/** Free-text tags of a batch (max 10, compared case-insensitively, stored as first typed). */
/**
 * Product photos of a "Ghép UGC" batch, in the order the user added them (position 0..COMPOSE_PRODUCTS_MAX-1), each
 * with its painted area (mask, required when there are 2+ products) and an optional short name. Position 0 is also
 * kept in generation_batches.product_asset_id / product_mask_asset_id (older code and rollbacks read those).
 */
export const generationBatchProducts = pgTable(
  "generation_batch_products",
  {
    batchId: uuid("batch_id")
      .notNull()
      .references(() => generationBatches.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    assetId: uuid("asset_id")
      .notNull()
      .references(() => assets.id),
    maskAssetId: uuid("mask_asset_id").references(() => assets.id),
    label: text("label"),
  },
  (t) => [
    primaryKey({ columns: [t.batchId, t.position] }),
    check(
      "generation_batch_products_position_chk",
      sql`${t.position} between 0 and ${sql.raw(String(COMPOSE_PRODUCTS_MAX - 1))}`
    ),
    check(
      "generation_batch_products_label_chk",
      sql`${t.label} is null or char_length(${t.label}) between 1 and ${sql.raw(String(PRODUCT_LABEL_MAX))}`
    ),
    index("generation_batch_products_asset_idx").on(t.assetId),
    index("generation_batch_products_mask_idx").on(t.maskAssetId),
  ]
)

export const batchTags = pgTable(
  "batch_tags",
  {
    batchId: uuid("batch_id")
      .notNull()
      .references(() => generationBatches.id, { onDelete: "cascade" }),
    tag: text("tag").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.batchId, t.tag] }),
    check("batch_tags_tag_chk", sql`char_length(${t.tag}) between 1 and 30`),
    uniqueIndex("batch_tags_batch_lower_uq").on(
      t.batchId,
      sql`lower(${t.tag})`
    ),
    index("batch_tags_lower_idx").on(sql`lower(${t.tag})`),
  ]
)

export const generationItems = pgTable(
  "generation_items",
  {
    id: pkId(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => generationBatches.id, { onDelete: "cascade" }),
    /** position in the batch (0-based, gaps after deletes; "Tạo thêm ảnh" appends after the highest) */
    idx: integer("idx").notNull(),
    status: text("status").notNull().default("queued"),
    variation: text("variation"),
    /**
     * "Tạo thêm ảnh" with an edited prompt: true = template_id / user_note / scene_text below replace the batch's for
     * this item (even when null); false = the item uses the batch's (every item of the first run)
     */
    promptOverride: boolean("prompt_override").notNull().default(false),
    templateId: uuid("template_id").references(() => promptTemplates.id, {
      onDelete: "set null",
    }),
    userNote: text("user_note"),
    sceneText: text("scene_text"),
    /**
     * Aspect ratio of this image when it differs from the batch's ("Tạo tiếp" / "Sửa và tạo lại" with another
     * ratio); null = the batch's aspect
     */
    aspect: text("aspect"),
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
    /**
     * SynthID step: true = the raiw-gateway returned a regenerated image that replaced the master (not a proof that no
     * detector finds it), false = attempted and the original was kept, null = step off
     */
    synthidRemoved: boolean("synthid_removed"),
    /** EXIF written into the output (make, model, date...) */
    exif: jsonb("exif").$type<Record<string, unknown>>(),
    logoPresetId: uuid("logo_preset_id").references(() => logoPresets.id, {
      onDelete: "set null",
    }),
    queuedAt: tz("queued_at").notNull().defaultNow(),
    startedAt: tz("started_at"),
    /**
     * last sign of life of the worker running this item ("generating" / "processing"), refreshed every HEARTBEAT_MS
     * (runner.ts). Older than HEARTBEAT_STALE_MS = the worker died (restart, crash, OOM): the reaper re-queues the item
     * within minutes instead of waiting STALE_AFTER_MS. null = claimed before heartbeats existed.
     */
    heartbeatAt: tz("heartbeat_at"),
    finishedAt: tz("finished_at"),
  },
  (t) => [
    check("generation_items_status_chk", inList(t.status, ITEM_STATUSES)),
    check(
      "generation_items_provider_chk",
      nullOrInList(t.provider, AI_PROVIDERS)
    ),
    check("generation_items_aspect_chk", nullOrInList(t.aspect, ASPECT_RATIOS)),
    check("generation_items_idx_chk", sql`${t.idx} >= 0`),
    check("generation_items_attempts_chk", sql`${t.attempts} >= 0`),
    uniqueIndex("generation_items_batch_idx_uq").on(t.batchId, t.idx),
    index("generation_items_status_idx")
      .on(t.status)
      .where(sql`${t.status} in ('queued', 'generating', 'processing')`),
    index("generation_items_account_idx").on(t.aiAccountId),
    index("generation_items_output_idx").on(t.outputAssetId),
    index("generation_items_logo_idx").on(t.logoPresetId),
    index("generation_items_template_idx").on(t.templateId),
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
