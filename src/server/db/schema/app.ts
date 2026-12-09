// App-wide settings, the human activity log and system update requests (architecture.md §4, update-system.md §3).
// app_settings / system_update_requests: shape of Ads-Agent-Simple src/server/db/schema/app.ts (v0.19.0).
import { sql } from "drizzle-orm"
import {
  check,
  index,
  inet,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import { UPDATE_REQUEST_STATUSES, UPDATE_REQUEST_STEPS } from "../enums"
import {
  createdAt,
  inList,
  nullOrInList,
  pkId,
  sqlValues,
  tz,
  updatedAt,
} from "./_shared"
import { user } from "./auth"

/** key/value settings; typed + validated with zod in src/server/settings/app-settings.ts */
export const appSettings = pgTable(
  "app_settings",
  {
    key: text("key").primaryKey(),
    value: jsonb("value").notNull(),
    updatedBy: text("updated_by").references(() => user.id, {
      onDelete: "set null",
    }),
    updatedAt: tz("updated_at").notNull().defaultNow(),
  },
  (t) => [index("app_settings_updated_by_idx").on(t.updatedBy)]
)

/**
 * Human actions, written in the SAME transaction as the business change (src/server/audit/activity.ts). No foreign
 * keys (snapshots of actor email / role instead) so deleting a user never loses history. metadata is redacted and
 * capped to 16 KB before insert.
 */
export const activityLog = pgTable(
  "activity_log",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    createdAt: createdAt(),
    actorId: text("actor_id"),
    actorEmail: text("actor_email"),
    actorRole: text("actor_role"),
    /** ACTIVITY_ACTIONS (enums.ts) - no CHECK: a new action must never lose a log row */
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    targetLabel: text("target_label"),
    /** success | failure */
    status: text("status").notNull().default("success"),
    ip: inet("ip"),
    userAgent: text("user_agent"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
  },
  (t) => [
    index("activity_log_actor_time_idx").on(t.actorId, t.createdAt.desc()),
    index("activity_log_action_time_idx").on(t.action, t.createdAt.desc()),
    index("activity_log_target_time_idx").on(
      t.targetType,
      t.targetId,
      t.createdAt.desc()
    ),
  ]
)

/** The web app only INSERTs a request; the separate updater service polls and executes it (update-system.md). */
export const systemUpdateRequests = pgTable(
  "system_update_requests",
  {
    id: pkId(),
    /** version running when the request was made */
    fromVersion: text("from_version").notNull(),
    /** semver without "v" - the updater re-validates it */
    targetVersion: text("target_version").notNull(),
    status: text("status").notNull().default("pending"),
    step: text("step"),
    /** short Vietnamese message shown in the UI (redacted) */
    message: text("message"),
    /** technical log tail, <= 64 KB, redacted (no tokens / passwords) */
    log: text("log"),
    requestedBy: text("requested_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    startedAt: tz("started_at"),
    finishedAt: tz("finished_at"),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      "system_update_requests_status_chk",
      inList(t.status, UPDATE_REQUEST_STATUSES)
    ),
    check(
      "system_update_requests_step_chk",
      nullOrInList(t.step, UPDATE_REQUEST_STEPS)
    ),
    // strict MAJOR.MINOR.PATCH: the value ends up in an image tag
    check(
      "system_update_requests_target_chk",
      sql`${t.targetVersion} ~ '^(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)$'`
    ),
    // at most ONE open request (pending or running) at any time
    uniqueIndex("system_update_requests_open_uq")
      .on(sql`(true)`)
      .where(sql`${t.status} in (${sqlValues(["pending", "running"])})`),
    index("system_update_requests_created_idx").on(t.createdAt.desc()),
    index("system_update_requests_requested_by_idx").on(t.requestedBy),
  ]
)
