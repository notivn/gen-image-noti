// Zod schemas for the admin settings forms (client + server). Stored shapes and defaults live in
// src/server/settings/app-settings.ts; these are the strict input checks with Vietnamese messages.
import { z } from "zod"

import "./zod-locale"

const intIn = (min: number, max: number) =>
  z
    .number({ error: `Nhập số nguyên từ ${min} đến ${max}.` })
    .int({ error: `Nhập số nguyên từ ${min} đến ${max}.` })
    .min(min, { error: `Nhập số nguyên từ ${min} đến ${max}.` })
    .max(max, { error: `Nhập số nguyên từ ${min} đến ${max}.` })

/**
 * Phones written into the random EXIF. null = every phone ("Tất cả", default). The server drops ids that are not in
 * PHONE_DEVICE_OPTIONS and stores null when the list covers every phone.
 */
export const phoneDevicesSchema = z
  .array(z.string().trim().min(1).max(80))
  .min(1, { error: "Chọn ít nhất 1 điện thoại hoặc bật Tất cả." })
  .max(200)
  .nullable()

/** /settings/image-processing form. */
export const imageProcessingFormSchema = z.object({
  jpgQuality: intIn(60, 100),
  keepMaster: z.boolean(),
  watermarkRemoval: z.boolean(),
  exifDaysBack: intIn(1, 365),
  maxUploadEdge: intIn(1024, 8192),
  /** null = keep forever */
  retentionDays: intIn(1, 3650).nullable(),
  phoneDevices: phoneDevicesSchema,
})
export type ImageProcessingFormInput = z.infer<typeof imageProcessingFormSchema>

/**
 * Normalises a phone selection against the known device ids: unknown ids dropped, duplicates removed, known order
 * kept. Returns null ("every phone") when the input is null or covers every known phone; [] when nothing known is
 * left (the caller rejects it).
 */
export function normalizePhoneDevices(
  selected: readonly string[] | null,
  knownIds: readonly string[]
): string[] | null {
  if (selected === null) return null
  const wanted = new Set(selected)
  const kept = knownIds.filter((id) => wanted.has(id))
  if (kept.length === knownIds.length) return null
  return kept
}
