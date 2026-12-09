// AI accounts known to the app (architecture.md §4). Tokens / cookies NEVER live here (AGENTS.md rule 5): only the
// gateway's reference. chatgpt: gateway_ref = account id in the chatgpt2api pool; gemini: gateway_ref = instance name
// from GEMINI_GATEWAYS (1 instance = 1 Google account).
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
} from "drizzle-orm/pg-core"

import { AI_ACCOUNT_STATUSES, AI_PROVIDERS } from "../enums"
import { createdAt, inList, pkId, tz, updatedAt } from "./_shared"

export const aiAccounts = pgTable(
  "ai_accounts",
  {
    id: pkId(),
    provider: text("provider").notNull(),
    label: text("label").notNull(),
    gatewayRef: text("gateway_ref").notNull().unique(),
    /** masked email ("ab***@gmail.com") - never the full address */
    emailHint: text("email_hint"),
    planHint: text("plan_hint"),
    status: text("status").notNull().default("active"),
    limitedUntil: tz("limited_until"),
    defaultModel: text("default_model"),
    /** lower = picked first */
    priority: integer("priority").notNull().default(100),
    enabled: boolean("enabled").notNull().default(true),
    autoRenew: boolean("auto_renew").notNull().default(false),
    accessExpiresAt: tz("access_expires_at"),
    imagesToday: integer("images_today").notNull().default(0),
    lastCheckedAt: tz("last_checked_at"),
    /** short Vietnamese text, redacted */
    lastError: text("last_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("ai_accounts_provider_chk", inList(t.provider, AI_PROVIDERS)),
    check("ai_accounts_status_chk", inList(t.status, AI_ACCOUNT_STATUSES)),
    check("ai_accounts_images_today_chk", sql`${t.imagesToday} >= 0`),
    index("ai_accounts_pick_idx").on(t.provider, t.enabled, t.priority),
  ]
)
