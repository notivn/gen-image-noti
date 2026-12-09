// Client-side shapes for /settings/users (mirror src/server/services/users.ts read models; no secrets).
// Ported from Ads-Agent-Simple src/app/(dashboard)/users/types.ts (v0.19.0) without Telegram/Zalo/approvals.
import type { ActionResult } from "@/lib/action-result"

export type Role = "admin" | "staff"

export interface UserRow {
  id: string
  name: string
  email: string
  role: Role
  twoFactorEnabled: boolean
  banned: boolean
  mustChangePassword: boolean
  createdAt: string
  lastLoginAt: string | null
}

/** Server actions passed down from the page (server component): client code never imports src/server. */
export interface UserActions {
  create: (input: unknown) => Promise<ActionResult<{ userId: string }>>
  changeRole: (input: unknown) => Promise<ActionResult>
  resetPassword: (input: unknown) => Promise<ActionResult>
  reset2fa: (input: unknown) => Promise<ActionResult>
  setBanned: (input: unknown) => Promise<ActionResult>
}
