// Prompt templates edited by admins + their revision history (product.md §4.6).
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uuid,
} from "drizzle-orm/pg-core"

import {
  ASPECT_RATIOS,
  BATCH_COUNT_MAX,
  BATCH_COUNT_MIN,
  GENERATION_MODES,
  PROVIDER_PREFS,
} from "../enums"
import { createdAt, inList, pkId, updatedAt } from "./_shared"
import { user } from "./auth"
import { assets } from "./media"

export const promptTemplates = pgTable(
  "prompt_templates",
  {
    id: pkId(),
    mode: text("mode").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    /** may contain {{note}}, {{scene}}, {{aspect}} */
    body: text("body").notNull(),
    /** one variation per entry (angle / scene / light / person) */
    variations: text("variations")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** labels for finding a template (giới tính, ngành hàng, cách dùng); studio filters by them */
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    defaultCount: integer("default_count").notNull().default(4),
    defaultAspect: text("default_aspect").notNull().default("1:1"),
    providerPref: text("provider_pref").notNull().default("auto"),
    previewAssetId: uuid("preview_asset_id").references(() => assets.id, {
      onDelete: "set null",
    }),
    active: boolean("active").notNull().default(true),
    sort: integer("sort").notNull().default(0),
    updatedBy: text("updated_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("prompt_templates_mode_chk", inList(t.mode, GENERATION_MODES)),
    check(
      "prompt_templates_aspect_chk",
      inList(t.defaultAspect, ASPECT_RATIOS)
    ),
    check(
      "prompt_templates_provider_chk",
      inList(t.providerPref, PROVIDER_PREFS)
    ),
    check(
      "prompt_templates_count_chk",
      sql`${t.defaultCount} between ${sql.raw(String(BATCH_COUNT_MIN))} and ${sql.raw(String(BATCH_COUNT_MAX))}`
    ),
    index("prompt_templates_list_idx").on(t.mode, t.active, t.sort),
    index("prompt_templates_preview_idx").on(t.previewAssetId),
    index("prompt_templates_updated_by_idx").on(t.updatedBy),
  ]
)

/** Templates a user starred: shown first in that user's /studio picker (a personal preference, not shared). */
export const promptTemplateStars = pgTable(
  "prompt_template_stars",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    templateId: uuid("template_id")
      .notNull()
      .references(() => promptTemplates.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.templateId] }),
    index("prompt_template_stars_template_idx").on(t.templateId),
  ]
)

/** Old versions of a template (written before every update; restore = copy back). */
export const promptTemplateRevisions = pgTable(
  "prompt_template_revisions",
  {
    id: pkId(),
    templateId: uuid("template_id")
      .notNull()
      .references(() => promptTemplates.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    variations: text("variations")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    editedBy: text("edited_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    index("prompt_template_revisions_template_idx").on(
      t.templateId,
      t.createdAt.desc()
    ),
    index("prompt_template_revisions_edited_by_idx").on(t.editedBy),
  ]
)
