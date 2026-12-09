// Version badge for the sidebar / user menus / update banner: running version for everyone; for admins the latest
// release known from the update-check job, the first lines of its notes and whether the banner was dismissed
// ("Để sau" cookie, per version). Reads the cached `update_state` setting only: never calls GitHub.
// Shape and rules ported from Ads-Agent-Simple src/server/updates/service.ts getVersionBadge (v0.19.0).
import "server-only"

import { cookies } from "next/headers"

import { UPDATE_BANNER_COOKIE, type VersionBadge } from "@/lib/update-types"
import { isNewerVersion, parseSemver } from "@/lib/version"
import { getSetting } from "@/server/settings/app-settings"

import { notesPreview, runningVersion as buildVersion } from "./check"

export function runningVersion(): string {
  return buildVersion()
}

/** Pure part of getVersionBadge (unit-tested). */
export function versionBadgeFrom(
  current: string,
  role: string | null | undefined,
  latestKnown: string | null,
  extra: { notes?: string | null; dismissedVersion?: string | null } = {}
): VersionBadge {
  if (role !== "admin")
    return { current, latestVersion: null, latestKnown: null }
  const newer =
    !!latestKnown &&
    !!parseSemver(current) &&
    isNewerVersion(latestKnown, current)
  if (!newer) return { current, latestVersion: null, latestKnown }
  return {
    current,
    latestVersion: latestKnown,
    latestKnown,
    notesPreview: notesPreview(extra.notes),
    bannerDismissed:
      !!extra.dismissedVersion && extra.dismissedVersion === latestKnown,
  }
}

async function dismissedVersion(): Promise<string | null> {
  try {
    const v = (await cookies()).get(UPDATE_BANNER_COOKIE)?.value ?? null
    return v && parseSemver(v) ? v : null
  } catch {
    return null
  }
}

export async function getVersionBadge(
  role: string | null | undefined
): Promise<VersionBadge> {
  const current = runningVersion()
  if (role !== "admin") return versionBadgeFrom(current, role, null)
  try {
    const [state, dismissed] = await Promise.all([
      getSetting("update_state"),
      dismissedVersion(),
    ])
    return versionBadgeFrom(current, role, state.latestVersion ?? null, {
      notes: state.notes,
      dismissedVersion: dismissed,
    })
  } catch {
    return versionBadgeFrom(current, role, null)
  }
}
