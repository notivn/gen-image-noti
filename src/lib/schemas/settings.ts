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

/** /settings/image-processing form (phoneDevices is edited separately, with the camera profile list). */
export const imageProcessingFormSchema = z.object({
  jpgQuality: intIn(60, 100),
  keepMaster: z.boolean(),
  watermarkRemoval: z.boolean(),
  exifDaysBack: intIn(1, 365),
  maxUploadEdge: intIn(1024, 8192),
  /** null = keep forever */
  retentionDays: intIn(1, 3650).nullable(),
})
export type ImageProcessingFormInput = z.infer<typeof imageProcessingFormSchema>
