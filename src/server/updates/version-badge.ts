// Version badge for the user menus: running version for everyone, latest known release for admins.
// Reads the cached `update_state` setting only (written by the update-check job); never calls GitHub.
// Shape and rules ported from Ads-Agent-Simple src/server/updates/service.ts getVersionBadge (v0.19.0).
import "server-only"

import type { VersionBadge } from "@/lib/update-types"
import { APP_VERSION, isNewerVersion, parseSemver } from "@/lib/version"
import { getSetting } from "@/server/settings/app-settings"

export function runningVersion(): string {
  return APP_VERSION
}

/** Pure part of getVersionBadge (unit-tested). */
export function versionBadgeFrom(
  current: string,
  role: string | null | undefined,
  latestKnown: string | null
): VersionBadge {
  if (role !== "admin") return { current, latestVersion: null, latestKnown: null }
  const newer =
    !!latestKnown &&
    !!parseSemver(current) &&
    isNewerVersion(latestKnown, current)
  return { current, latestVersion: newer ? latestKnown : null, latestKnown }
}

export async function getVersionBadge(
  role: string | null | undefined
): Promise<VersionBadge> {
  const current = runningVersion()
  if (role !== "admin") return versionBadgeFrom(current, role, null)
  try {
    const state = await getSetting("update_state")
    return versionBadgeFrom(current, role, state.latestVersion ?? null)
  } catch {
    return versionBadgeFrom(current, role, null)
  }
}
