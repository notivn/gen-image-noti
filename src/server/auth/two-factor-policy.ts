// 2FA enforcement policy from app_settings (framework-free: used by pages, actions, Better Auth hooks, CLI).
// Ported from Ads-Agent-Simple (v0.19.0). 2FA is OPTIONAL by default - recommended for admins (they manage the AI
// accounts), never forced unless a stored setting turns it on:
//   require_2fa_admin - admins must enroll 2FA (default OFF; a stored value is honoured, including an older `false`)
//   require_2fa_all   - every user must enroll 2FA (default OFF; implies admins)
// Only a stored JSON `true` turns a requirement on (a malformed value reads as off, like getAllSettings' default).
// Reading the settings fails CLOSED (required) so a DB hiccup never silently relaxes an enabled policy.
import { inArray } from "drizzle-orm"
import { db, type Tx } from "@/server/db"
import { appSettings } from "@/server/db/schema"

export interface TwoFactorPolicy {
  /** admins must have 2FA */
  admin: boolean
  /** everyone must have 2FA (implies admin) */
  all: boolean
  /** the settings could not be read: both flags are the fail-closed default, not what an admin chose */
  unverified?: true
}

const POLICY_KEYS = ["require_2fa_admin", "require_2fa_all"] as const

export async function readTwoFactorPolicy(
  tx: Tx | typeof db = db
): Promise<TwoFactorPolicy> {
  try {
    const rows = await tx
      .select({ key: appSettings.key, value: appSettings.value })
      .from(appSettings)
      .where(inArray(appSettings.key, [...POLICY_KEYS]))
    const on = (k: (typeof POLICY_KEYS)[number]) =>
      rows.some((r) => r.key === k && r.value === true)
    return { admin: on("require_2fa_admin"), all: on("require_2fa_all") }
  } catch {
    return { admin: true, all: true, unverified: true }
  }
}

/** Does the policy require a user with this role to have 2FA? */
export function twoFactorRequiredFor(
  role: string | null | undefined,
  p: TwoFactorPolicy
): boolean {
  return role === "admin" ? p.admin || p.all : p.all
}

/** The forced enrolment page (= ROUTES.enable2fa of session.ts, which is not framework-free). */
export const ENABLE_2FA_PATH = "/security/enable-2fa"
/** Landing page after /setup (no onboarding wizard in this app) */
export const HOME_PATH = "/"

/**
 * Where /setup sends the freshly signed-in first admin: the overview page, or through the forced enrolment first when
 * the policy requires 2FA for admins.
 */
export function firstAdminLandingPath(p: TwoFactorPolicy): string {
  return twoFactorRequiredFor("admin", p) ? ENABLE_2FA_PATH : HOME_PATH
}
