// Typed app_settings (key -> jsonb). Every key has a zod schema with defaults: a missing row, a missing field or an
// invalid stored value reads as the default (field by field), so old rows keep working after a field is added.
// Framework-free (no `next/*`): used by pages, server actions, the worker and scripts.
//
//   const ip = await getSetting("image_processing")            // fully typed, defaults applied
//   await withTx((tx) => setSetting(tx, "team_can_view", false, actorOf(user)))   // + activity_log row
import { eq, inArray } from "drizzle-orm"
import { z } from "zod"

import { logActivity, type ActivityActor } from "@/server/audit/activity"
import { db, type DbOrTx } from "@/server/db"
import { appSettings } from "@/server/db/schema"

const bool = (d: boolean) => z.boolean().catch(d)
const int = (min: number, max: number, d: number) =>
  z.number().int().min(min).max(max).catch(d)

/** Post-processing options (product.md §7, image-pipeline.md). Edited on /settings/image-processing. */
export const imageProcessingSchema = z
  .object({
    /** JPG quality of the exported file */
    jpgQuality: int(60, 100, 95),
    /** keep the lossless master PNG next to the JPG (re-apply logo without re-encoding twice) */
    keepMaster: bool(true),
    /** ids of camera-profiles PHONE_DEVICES that may be written into EXIF; null = every device */
    phoneDevices: z
      .array(z.string().min(1).max(80))
      .max(200)
      .nullable()
      .catch(null),
    /** random EXIF capture date within the last N days */
    exifDaysBack: int(1, 365, 30),
    /** uploads are downscaled to this longest edge (px) */
    maxUploadEdge: int(1024, 8192, 4096),
    /** remove the visible Gemini watermark */
    watermarkRemoval: bool(true),
    /** remove invisible watermarks (SynthID) via diffusion regeneration (research, needs raiw-gateway + GPU) */
    synthidRemoval: bool(false),
    /** delete generated images after N days (media-cleanup job); null = keep forever (product.md §4.9) */
    retentionDays: z.number().int().min(1).max(3650).nullable().catch(null),
  })
  .catch({
    jpgQuality: 95,
    keepMaster: true,
    phoneDevices: null,
    exifDaysBack: 30,
    maxUploadEdge: 4096,
    watermarkRemoval: true,
    synthidRemoval: false,
    retentionDays: null,
  })
export type ImageProcessingSettings = z.infer<typeof imageProcessingSchema>

/** Result of the last GitHub release check (written by the update-check job). */
export const updateStateSchema = z
  .object({
    latestVersion: z.string().max(40).nullable().catch(null),
    latestTag: z.string().max(60).nullable().catch(null),
    url: z.string().max(500).nullable().catch(null),
    /** plain text, rendered escaped */
    notes: z.string().max(4000).nullable().catch(null),
    publishedAt: z.string().max(40).nullable().catch(null),
    checkedAt: z.string().max(40).nullable().catch(null),
    checkError: z
      .object({
        at: z.string().max(40),
        message: z.string().max(500),
        code: z.string().max(40).optional(),
      })
      .nullable()
      .catch(null),
  })
  .catch({
    latestVersion: null,
    latestTag: null,
    url: null,
    notes: null,
    publishedAt: null,
    checkedAt: null,
    checkError: null,
  })
export type UpdateState = z.infer<typeof updateStateSchema>

export const SETTING_SCHEMAS = {
  /** staff can open (view / download) images of other users; admins always can (open-questions.md, "Tạm dùng") */
  team_can_view: bool(true),
  image_processing: imageProcessingSchema,
  /** ask the ChatGPT gateway to hide image chats after generation */
  chatgpt_hide_image_chats: bool(true),
  update_state: updateStateSchema,
  /** 2FA policy (read by src/server/auth/two-factor-policy.ts - only a stored `true` turns it on) */
  require_2fa_admin: bool(false),
  require_2fa_all: bool(false),
  /** absolute session lifetime cap in hours (src/server/auth/session.ts) */
  session_max_hours: int(1, 24 * 30, 12),
} as const

export type SettingKey = keyof typeof SETTING_SCHEMAS
export type SettingValue<K extends SettingKey> = z.infer<
  (typeof SETTING_SCHEMAS)[K]
>
export const SETTING_KEYS = Object.keys(SETTING_SCHEMAS) as SettingKey[]

/** Parse a stored jsonb value (undefined = no row) into the typed value, defaults applied. */
export function parseSetting<K extends SettingKey>(
  key: K,
  raw: unknown
): SettingValue<K> {
  // every schema ends in .catch(default): absent (undefined / null) or invalid values read as the default
  const schema = SETTING_SCHEMAS[key] as unknown as z.ZodType<SettingValue<K>>
  return schema.parse(raw)
}

/** Default value of a setting (what an empty database reads as). */
export function settingDefault<K extends SettingKey>(key: K): SettingValue<K> {
  return parseSetting(key, undefined)
}

export async function getSetting<K extends SettingKey>(
  key: K,
  tx: DbOrTx = db
): Promise<SettingValue<K>> {
  const [row] = await tx
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, key))
    .limit(1)
  return parseSetting(key, row?.value)
}

export async function getSettings<K extends SettingKey>(
  keys: readonly K[],
  tx: DbOrTx = db
): Promise<{ [P in K]: SettingValue<P> }> {
  const rows = keys.length
    ? await tx
        .select({ key: appSettings.key, value: appSettings.value })
        .from(appSettings)
        .where(inArray(appSettings.key, [...keys]))
    : []
  const byKey = new Map(rows.map((r) => [r.key, r.value]))
  const out = {} as { [P in K]: SettingValue<P> }
  for (const k of keys) out[k] = parseSetting(k, byKey.get(k))
  return out
}

/**
 * Validate + store a setting and write its `settings.update` activity row in the SAME transaction (pass the business
 * transaction as `tx`). The value is validated strictly: an invalid value throws instead of silently becoming the
 * default. `actor` null = system (update-check job).
 */
export async function setSetting<K extends SettingKey>(
  tx: DbOrTx,
  key: K,
  value: SettingValue<K>,
  actor: ActivityActor | null,
  opts: { log?: boolean } = {}
): Promise<SettingValue<K>> {
  const parsed = parseSetting(key, value)
  if (JSON.stringify(parsed) !== JSON.stringify(value))
    throw new Error(`setSetting: invalid value for ${key}`)
  const [before] = await tx
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, key))
    .limit(1)
  await tx
    .insert(appSettings)
    .values({ key, value: parsed as unknown, updatedBy: actor?.id ?? null })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        value: parsed as unknown,
        updatedBy: actor?.id ?? null,
        updatedAt: new Date(),
      },
    })
  if (opts.log !== false) {
    await logActivity(tx, {
      actor: actor ?? { id: null, email: null, role: "system" },
      action: "settings.update",
      target: { type: "setting", id: key, label: key },
      metadata: { before: before?.value ?? null, after: parsed },
    })
  }
  return parsed
}
