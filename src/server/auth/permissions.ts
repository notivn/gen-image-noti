// Role-based access control statements for Better Auth's admin plugin (roles admin / staff, product.md §2).
// Ported from Ads-Agent-Simple src/server/auth/permissions.ts (v0.19.0) with this app's resources.
import { createAccessControl } from "better-auth/plugins/access"
import { adminAc, defaultStatements } from "better-auth/plugins/admin/access"

export const statement = {
  ...defaultStatements,
  generation: ["read", "create", "delete", "read_all"],
  library: ["read", "delete", "read_all"],
  asset: ["read", "create", "update", "delete"],
  ai_account: ["read", "create", "update", "delete"],
  setting: ["read", "update"],
} as const

export const ac = createAccessControl(statement)

export const adminRole = ac.newRole({
  ...adminAc.statements,
  generation: ["read", "create", "delete", "read_all"],
  library: ["read", "delete", "read_all"],
  asset: ["read", "create", "update", "delete"],
  ai_account: ["read", "create", "update", "delete"],
  setting: ["read", "update"],
})

/** Staff: generate images, use the library and the shared assets. No AI accounts, users, settings or updates. */
export const staffRole = ac.newRole({
  generation: ["read", "create", "delete"],
  library: ["read", "delete"],
  asset: ["read", "create"],
})

export const ROLES = ["admin", "staff"] as const
export type AppRole = (typeof ROLES)[number]
