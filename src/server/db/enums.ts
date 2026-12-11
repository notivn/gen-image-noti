// Value sets of the text + CHECK columns (one source for the schema, zod schemas and services). Client-safe: no
// imports. Adding a value = add it here + generate a migration (the CHECK constraint changes).

/** pg_advisory_lock id of scripts/migrate.ts (Ads Agent uses 7272801 - never the same lock) */
export const MIGRATION_LOCK_ID = 7373801

export const AI_PROVIDERS = ["chatgpt", "gemini"] as const
export type AiProvider = (typeof AI_PROVIDERS)[number]

export const AI_ACCOUNT_STATUSES = [
  "active",
  "usage_limited",
  "auth_failed",
  "blocked",
  "disabled",
] as const
export type AiAccountStatus = (typeof AI_ACCOUNT_STATUSES)[number]

export const ASSET_KINDS = [
  "source",
  "product",
  "mask",
  "character",
  "background",
  "logo",
  "master",
  "output",
  "thumb",
  "raw",
  "preview",
] as const
export type AssetKind = (typeof ASSET_KINDS)[number]

export const GENERATION_MODES = ["feedback", "compose"] as const
export type GenerationMode = (typeof GENERATION_MODES)[number]

export const PROVIDER_PREFS = ["auto", "random", "chatgpt", "gemini"] as const
export type ProviderPref = (typeof PROVIDER_PREFS)[number]

export const ASPECT_RATIOS = ["1:1", "4:5", "3:4", "9:16", "16:9"] as const
export type AspectRatio = (typeof ASPECT_RATIOS)[number]

export const BATCH_STATUSES = [
  "queued",
  "running",
  "done",
  "partial",
  "failed",
  "cancelled",
] as const
export type BatchStatus = (typeof BATCH_STATUSES)[number]

export const ITEM_STATUSES = [
  "queued",
  "generating",
  "processing",
  "done",
  "failed",
  "cancelled",
] as const
export type ItemStatus = (typeof ITEM_STATUSES)[number]

export const OUTPUT_VERSION_KINDS = ["plain", "logo"] as const
export type OutputVersionKind = (typeof OUTPUT_VERSION_KINDS)[number]

/**
 * Who may open a share link of a library image (.agents/references/share-links.md): signed-in users of this app,
 * anyone with the link, or anyone with the link + the password.
 */
export const SHARE_LINK_MODES = ["account", "public", "password"] as const
export type ShareLinkMode = (typeof SHARE_LINK_MODES)[number]

/** batch size limits (product.md §4.1): images per run (Tạo ảnh, "Tạo thêm ảnh") */
export const BATCH_COUNT_MIN = 1
export const BATCH_COUNT_MAX = 20
/** images one batch may hold in total ("Tạo thêm ảnh" appends runs to a finished batch) */
export const BATCH_TOTAL_MAX = 100

/** "Ghép UGC": product photos of one batch (áo, quần, túi, giày...), each with its own painted area */
export const COMPOSE_PRODUCTS_MAX = 6
/** optional short name of a compose product ("áo sơ mi trắng"), sent to the AI */
export const PRODUCT_LABEL_MAX = 60

export const UPDATE_REQUEST_STATUSES = [
  "pending",
  "running",
  "succeeded",
  "failed",
  "rolled_back",
] as const
export const UPDATE_REQUEST_STEPS = [
  "drain",
  "backup",
  "pull",
  "migrate",
  "restart",
  "healthcheck",
  "rollback",
] as const

/** activity_log.action values (TypeScript-checked; the column has no CHECK so a new action never loses a row) */
export const ACTIVITY_ACTIONS = [
  // auth
  "auth.login.success",
  "auth.login.failure",
  "auth.logout",
  "auth.password.change",
  "auth.2fa.enable",
  "auth.2fa.disable",
  "auth.2fa.backup_codes.regenerate",
  "setup.first_admin",
  // users
  "user.create",
  "user.update",
  "user.role.change",
  "user.ban",
  "user.unban",
  "user.delete",
  "user.password.reset",
  "user.2fa.reset",
  "user.sessions.revoke",
  // settings
  "settings.update",
  // AI accounts
  "ai_account.create",
  "ai_account.update",
  "ai_account.delete",
  "ai_account.reconnect",
  // library / generation
  "batch.create",
  "batch.extend",
  "batch.cancel",
  "batch.delete",
  "batch.rename",
  "batch.move",
  "batch.tag",
  "batch_folder.create",
  "batch_folder.rename",
  "batch_folder.delete",
  "item.retry",
  "item.delete",
  "output.logo.apply",
  "output.logo.remove",
  // share links of library images (.agents/references/share-links.md)
  "share.create",
  "share.update",
  "share.revoke",
  "share.delete",
  // assets
  "asset.delete",
  "character.create",
  "character.update",
  "character.delete",
  "character_tag.create",
  "character_tag.rename",
  "character_tag.delete",
  "background.create",
  "background.update",
  "background.delete",
  "background_tag.create",
  "background_tag.rename",
  "background_tag.delete",
  "logo_preset.create",
  "logo_preset.update",
  "logo_preset.delete",
  "prompt_template.create",
  "prompt_template.update",
  "prompt_template.restore",
  "prompt_template.delete",
  // system
  "system.update_requested",
  "system.update_check",
] as const
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number]
