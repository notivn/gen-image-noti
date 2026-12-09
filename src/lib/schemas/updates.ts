// "Cập nhật ngay" input (update-system.md): target version + re-auth fields. Safe for client and server.
import { z } from "zod"

import "./zod-locale"

import { updates as t } from "@/lib/i18n/vi/updates"

import { reauthFieldsShape } from "./reauth"

/** strict MAJOR.MINOR.PATCH, no "v" (same rule as the DB CHECK of system_update_requests.target_version) */
export const targetVersionSchema = z
  .string()
  .regex(
    /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/,
    t.errors.invalidTarget
  )

export const startUpdateSchema = z.object({
  targetVersion: targetVersionSchema,
  ...reauthFieldsShape,
})
export type StartUpdateInput = z.input<typeof startUpdateSchema>
