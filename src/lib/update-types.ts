// Client-safe shapes of the update system (.agents/references/update-system.md). Plain serialisable data: the server
// builds them, the /settings/updates page renders them. Copied from Ads-Agent-Simple src/lib/update-types.ts (v0.19.0).

/** Steps the `updater` reports, in execution order (`rollback` only appears after a failure). */
// "drain" runs first - pauses the worker (no new generation jobs) before the backup.
export const UPDATE_STEPS = [
  "drain",
  "backup",
  "pull",
  "migrate",
  "restart",
  "healthcheck",
] as const
export type UpdateStepName = (typeof UPDATE_STEPS)[number] | "rollback"

/**
 * Where new versions come from (`UPDATE_SOURCE` of .env): `release` = signed images on GHCR (default);
 * `branch` = source build (scripts/deploy-vps.sh): version = package.json at the head of UPDATE_BRANCH, the updater
 * fetches the code and builds the images on the server.
 */
export type UpdateSourceMode = "release" | "branch"

/** Branch mode builds BEFORE pausing the worker (the build does not touch the running version): same DB steps, other order. */
export const UPDATE_STEPS_BRANCH = [
  "pull",
  "drain",
  "backup",
  "migrate",
  "restart",
  "healthcheck",
] as const

export function updateStepsFor(
  source: UpdateSourceMode | null | undefined
): readonly UpdateStepName[] {
  return source === "branch" ? UPDATE_STEPS_BRANCH : UPDATE_STEPS
}

export const UPDATE_REQUEST_STATUSES = [
  "pending",
  "running",
  "succeeded",
  "failed",
  "rolled_back",
] as const
export type UpdateRequestStatus = (typeof UPDATE_REQUEST_STATUSES)[number]

/** `updater` writes a heartbeat every 30 s; the UI treats it as online while the last one is younger than this. */
export const UPDATER_ONLINE_WINDOW_MS = 90_000

export interface LatestRelease {
  /** semver without "v" */
  version: string
  /** git tag, "v1.2.0" */
  tag: string
  publishedAt: string | null
  /** plain text, <= 4000 chars - render escaped (never as HTML) */
  notes: string
  url: string
  checkedAt: string
  /** branch mode only: SHA (40 hex) of the head commit of UPDATE_BRANCH the version was read from */
  commit?: string | null
}

export interface UpdateCheckFailure {
  at: string
  message: string
  /** machine code of the failure (e.g. "no_release"); absent on rows stored before it existed */
  code?: string
}

export interface UpdateRequestView {
  id: string
  fromVersion: string
  targetVersion: string
  status: UpdateRequestStatus
  step: UpdateStepName | null
  message: string | null
  requestedBy: string | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  /** redacted technical log tail - only filled for the open request (`UpdateStatus.active`) */
  log?: string | null
}

/** Why the "Cập nhật" button cannot be used right now (null = it can). */
export type UpdateBlockReason =
  "no_update" | "dev_build" | "busy" | "updater_offline"

export interface UpdateStatus {
  /** running version, semver without "v" (or "dev") */
  current: string
  /** UPDATE_SOURCE of this installation (labels / order of the steps, manual commands) */
  source: UpdateSourceMode
  /** the running build is a release (strict semver), i.e. comparable with `latest` */
  currentIsRelease: boolean
  latest: LatestRelease | null
  /** `latest` is strictly newer than `current` */
  hasUpdate: boolean
  checkError: UpdateCheckFailure | null
  updater: {
    online: boolean
    lastSeenAt: string | null
    version: string | null
  }
  /** the pending/running request, if any */
  active: UpdateRequestView | null
  /** newest first, at most 10 (includes `active`) */
  history: UpdateRequestView[]
  blockReason: UpdateBlockReason | null
  /** shell lines for a manual update on the server (shown when the updater is offline); null when nothing to install */
  manualCommands: string[] | null
  /** server clock when the snapshot was built */
  serverTime: string
}

/** Cheap summary for the user menu (layout): every user gets `current`, only admins get `latestVersion`. */
export interface VersionBadge {
  current: string
  /** set only for admins when a newer release is known */
  latestVersion: string | null
  /** admins only: the latest release seen on GitHub (newer or not); null when never checked */
  latestKnown: string | null
  /** admins only, when `latestVersion` is set: first non-empty lines of its release notes (plain text) */
  notesPreview?: string[]
  /** admins only: the update banner was dismissed ("Để sau") for `latestVersion` */
  bannerDismissed?: boolean
}

/** Cookie remembering "Để sau" of the update banner (value = the dismissed version), 180 days. */
export const UPDATE_BANNER_COOKIE = "gen_update_banner_dismissed"
export const UPDATE_BANNER_COOKIE_MAX_AGE = 180 * 24 * 60 * 60
