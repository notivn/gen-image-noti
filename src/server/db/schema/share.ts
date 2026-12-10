// Share links of library images (product.md §4.4b, .agents/references/share-links.md): one row = one link to the
// CURRENT output JPG of one generation item, opened at /s/<token>. The token itself is never stored in clear: only
// its SHA-256 (lookup, unique) and, when ENCRYPTION_KEYS is set, an AES-256-GCM copy so the owner can copy the link
// again later. Items cascade (deleting / purging an image removes its links); a soft-deleted batch makes them dead
// (checked on every request) until the media-cleanup job purges the batch row.
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import { SHARE_LINK_MODES } from "../enums"
import { createdAt, inList, pkId, tz, updatedAt } from "./_shared"
import { user } from "./auth"
import { generationBatches, generationItems } from "./generation"

export const shareLinks = pgTable(
  "share_links",
  {
    id: pkId(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => generationItems.id, { onDelete: "cascade" }),
    /** denormalised from the item (list / filters); cascades with the batch row when it is purged */
    batchId: uuid("batch_id")
      .notNull()
      .references(() => generationBatches.id, { onDelete: "cascade" }),
    /** creator; deleting the user removes the links they made (a link is that user's capability) */
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** hex SHA-256 of the 256-bit token (src/server/share/token.ts) */
    tokenHash: text("token_hash").notNull(),
    /** secret-box (ENCRYPTION_KEYS) of the token, so "Sao chép link" works later; null = key not configured */
    tokenEnc: text("token_enc"),
    mode: text("mode").notNull(),
    /** scrypt hash (src/server/share/password.ts), only in mode "password" */
    passwordHash: text("password_hash"),
    /**
     * bumped on every change of mode / password: an unlock cookie carries the version it was issued for, so changing
     * the password (or the mode) signs every visitor out at once
     */
    accessVersion: integer("access_version").notNull().default(1),
    /** the shared page offers "Tải ảnh" */
    allowDownload: boolean("allow_download").notNull().default(true),
    /** null = never expires */
    expiresAt: tz("expires_at"),
    /** set by "Thu hồi": the link stops working at once, the row stays (shown as "Đã thu hồi") */
    revokedAt: tz("revoked_at"),
    revokedBy: text("revoked_by").references(() => user.id, {
      onDelete: "set null",
    }),
    viewCount: integer("view_count").notNull().default(0),
    lastViewedAt: tz("last_viewed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("share_links_mode_chk", inList(t.mode, SHARE_LINK_MODES)),
    // a password exactly when the mode needs one
    check(
      "share_links_password_chk",
      sql`(${t.mode} = 'password') = (${t.passwordHash} is not null)`
    ),
    check("share_links_token_hash_chk", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check("share_links_views_chk", sql`${t.viewCount} >= 0`),
    uniqueIndex("share_links_token_hash_uq").on(t.tokenHash),
    index("share_links_item_idx").on(t.itemId),
    index("share_links_batch_idx").on(t.batchId),
    index("share_links_created_by_time_idx").on(
      t.createdBy,
      t.createdAt.desc()
    ),
    index("share_links_time_idx").on(t.createdAt.desc()),
    index("share_links_revoked_by_idx").on(t.revokedBy),
  ]
)
