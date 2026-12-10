// Release check (update-system.md "Kiểm tra bản mới"): GitHub Releases API of UPDATE_REPO -> app_settings.update_state.
// Framework-free (no `next/*`, no `server-only`): runs in the worker (update-check job) - the web never talks to
// GitHub and never holds UPDATE_GITHUB_TOKEN. Also the internal keys the updater writes (updater_heartbeat,
// update_drain, worker_drained) are read here.
// Ported from Ads-Agent-Simple src/server/updates/check.ts (v0.19.0, 9b85898): release mode only, results stored in
// the single typed `update_state` setting of this project.
import { eq, inArray } from "drizzle-orm"
import { z } from "zod"

import { updates as t } from "@/lib/i18n/vi/updates"
import type { LatestRelease, UpdateCheckFailure } from "@/lib/update-types"
import { parseSemver, pickLatestTag, versionFromTag } from "@/lib/version"
import { logActivity } from "@/server/audit/activity"
import { db, type DbOrTx } from "@/server/db"
import { appSettings } from "@/server/db/schema"
import {
  getSetting,
  parseSetting,
  setSetting,
  type UpdateState,
} from "@/server/settings/app-settings"

import packageJson from "../../../package.json"

export const UPDATER_HEARTBEAT_KEY = "updater_heartbeat"
export const UPDATE_DRAIN_KEY = "update_drain"
export const WORKER_DRAINED_KEY = "worker_drained"

export const NOTES_MAX_CHARS = 4000
export const GITHUB_TIMEOUT_MS = 10_000

const REPO_RE = /^[A-Za-z0-9._-]{1,100}\/[A-Za-z0-9._-]{1,100}$/
/** GitHub answers are small JSON documents; anything bigger is not what we asked for */
const MAX_RESPONSE_CHARS = 1_000_000
/** Redirects are followed by hand: the Authorization header must never leave api.github.com */
const GITHUB_API_ORIGIN = "https://api.github.com"
const MAX_REDIRECTS = 2

/**
 * Version of THIS build: `APP_BUILD_VERSION` (baked into the image from the release tag), else package.json.
 * Single source of the running version (web, worker, CLI).
 */
export function runningVersion(
  env: Record<string, string | undefined> = process.env
): string {
  const raw = env.APP_BUILD_VERSION?.trim()
  if (raw) {
    const stripped = raw.startsWith("v") ? raw.slice(1) : raw
    if (parseSemver(stripped)) return stripped
    const safe = raw.replace(/[^\w.\-+]/g, "").slice(0, 32)
    if (safe) return safe
  }
  return packageJson.version
}

/** owner/name where neither part is only dots ("." / ".." would collapse the URL path) */
export function isValidRepo(repo: string): boolean {
  return REPO_RE.test(repo) && repo.split("/").every((p) => !/^\.+$/.test(p))
}

export type UpdateCheckErrorCode =
  | "no_repo"
  | "bad_repo"
  | "no_release"
  | "unauthorized"
  | "forbidden"
  | "rate_limited"
  | "unavailable"
  | "timeout"
  | "network"
  | "bad_response"

/** Expected failure of a release check; `message` is a safe Vietnamese sentence (never contains the token). */
export class UpdateCheckError extends Error {
  constructor(
    public readonly code: UpdateCheckErrorCode,
    message: string
  ) {
    super(message)
    this.name = "UpdateCheckError"
  }
}

/** Release repository of this project (owner decision 2026-12-10); `UPDATE_REPO` overrides it, `none` disables. */
export const DEFAULT_UPDATE_REPO = "notivn/gen-image-noti"

export interface UpdateSource {
  /** owner/name; null = update checks turned off (UPDATE_REPO=none) */
  repo: string | null
  /** optional token for a private repository - only the worker has it */
  token: string | null
}

export function readUpdateSource(
  env: Record<string, string | undefined> = process.env
): UpdateSource {
  const repo = env.UPDATE_REPO?.trim() || DEFAULT_UPDATE_REPO
  return {
    repo: repo.toLowerCase() === "none" ? null : repo,
    token: env.UPDATE_GITHUB_TOKEN?.trim() || null,
  }
}

export interface FetchLatestOptions {
  source?: UpdateSource
  fetchImpl?: typeof fetch
  timeoutMs?: number
  signal?: AbortSignal
  now?: Date
}

const releaseSchema = z.object({
  tag_name: z.string().min(1).max(200),
  body: z.string().nullish(),
  html_url: z.string().nullish(),
  published_at: z.string().nullish(),
  draft: z.boolean().optional(),
  prerelease: z.boolean().optional(),
})
const tagsSchema = z.array(z.object({ name: z.string().max(200) }))

/** Release notes -> plain text <= 4000 chars (control / bidi characters removed; the UI renders it escaped). */
export function sanitizeNotes(body: string | null | undefined): string {
  const s = (body ?? "")
    .replace(/\r\n?/g, "\n")
    // C0 controls except \t \n, DEL, zero-width + bidi controls, BOM
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩﻿]/g, "")
    .trim()
  if (s.length <= NOTES_MAX_CHARS) return s
  let cut = s.slice(0, NOTES_MAX_CHARS - 1)
  const last = cut.charCodeAt(cut.length - 1)
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1) // never split a surrogate pair
  return `${cut.trimEnd()}…`
}

/** a markdown heading ("## Sửa lỗi") or an all-caps section title of release-notes/ ("TÍNH NĂNG", "SỬA LỖI") */
function isSectionTitle(line: string): boolean {
  return (
    /^#/.test(line) ||
    (line.length >= 3 &&
      line === line.toLocaleUpperCase("vi") &&
      /\p{Lu}{3}/u.test(line))
  )
}

/** First `max` content lines of the notes (banner preview): section titles skipped, list markers removed. */
export function notesPreview(
  notes: string | null | undefined,
  max = 3
): string[] {
  return (notes ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !isSectionTitle(l))
    .map((l) => l.replace(/^[>*•-]+\s*/, "").trim())
    .filter(Boolean)
    .slice(0, max)
    .map((l) => (l.length > 200 ? `${l.slice(0, 199)}…` : l))
}

function isoOrNull(v: string | null | undefined): string | null {
  if (!v) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

function formatReset(resetEpochSec: number, now: Date): string {
  const mins = Math.max(
    1,
    Math.ceil((resetEpochSec * 1000 - now.getTime()) / 60_000)
  )
  return mins >= 60 ? `${Math.ceil(mins / 60)} giờ` : `${mins} phút`
}

async function errorForStatus(
  res: Response,
  now: Date
): Promise<UpdateCheckError> {
  const status = res.status
  if (status === 401)
    return new UpdateCheckError("unauthorized", t.github.unauthorized)
  if (status === 403 || status === 429) {
    const remaining = res.headers.get("x-ratelimit-remaining")
    const retryAfter = res.headers.get("retry-after")
    let limited = status === 429 || remaining === "0" || retryAfter !== null
    if (!limited) {
      try {
        limited = (await res.clone().text())
          .slice(0, 2000)
          .toLowerCase()
          .includes("rate limit")
      } catch {
        /* body unreadable: plain forbidden */
      }
    }
    if (limited) {
      const reset = Number(res.headers.get("x-ratelimit-reset"))
      if (Number.isFinite(reset) && reset > 0)
        return new UpdateCheckError(
          "rate_limited",
          t.github.rateLimitedAt(formatReset(reset, now))
        )
      return new UpdateCheckError("rate_limited", t.github.rateLimited)
    }
    return new UpdateCheckError("forbidden", t.github.forbidden)
  }
  return new UpdateCheckError("unavailable", t.github.unavailable)
}

/** GitHub REST client of one check: timeout, redirects only within api.github.com, <= 1 MB answers. */
function githubClient(
  repo: string,
  token: string | null,
  opts: FetchLatestOptions
) {
  const doFetch = opts.fetchImpl ?? fetch
  const base = `${GITHUB_API_ORIGIN}/repos/${repo}`
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "gen-image-update-check",
  }
  if (token) headers.Authorization = `Bearer ${token}`

  const get = async (p: string): Promise<Response> => {
    const timeout = AbortSignal.timeout(opts.timeoutMs ?? GITHUB_TIMEOUT_MS)
    const signal = opts.signal
      ? AbortSignal.any([timeout, opts.signal])
      : timeout
    let url = `${base}${p}`
    for (let hop = 0; ; hop++) {
      let res: Response
      try {
        res = await doFetch(url, {
          headers,
          signal,
          cache: "no-store",
          redirect: "manual",
        })
      } catch (e) {
        const name = (e as { name?: string } | null)?.name
        if (
          name === "TimeoutError" ||
          (name === "AbortError" && timeout.aborted)
        )
          throw new UpdateCheckError("timeout", t.github.timeout)
        throw new UpdateCheckError("network", t.github.network)
      }
      if (res.status < 300 || res.status >= 400) return res
      await res.body?.cancel().catch(() => {})
      let next: URL | null = null
      try {
        const location = res.headers.get("location")
        next = location ? new URL(location, url) : null
      } catch {
        /* malformed location */
      }
      if (hop >= MAX_REDIRECTS || next?.origin !== GITHUB_API_ORIGIN)
        throw new UpdateCheckError("unavailable", t.github.unavailable)
      url = next.toString()
    }
  }
  const readJson = async (res: Response): Promise<unknown> => {
    try {
      const declared = Number(res.headers.get("content-length"))
      if (Number.isFinite(declared) && declared > MAX_RESPONSE_CHARS)
        throw new Error("too large")
      const text = await res.text()
      if (text.length > MAX_RESPONSE_CHARS) throw new Error("too large")
      return JSON.parse(text) as unknown
    } catch {
      throw new UpdateCheckError("bad_response", t.github.badResponse)
    }
  }
  return { get, readJson }
}

/**
 * Newest version offered to this installation: GET /releases/latest (published, non-draft, non-pre-release, tag
 * `vX.Y.Z`); without one, the highest strict-semver tag of /tags. Pre-release tags (`-rc`) are never offered.
 * Throws UpdateCheckError. The token goes only into the Authorization header, never into a message.
 */
export async function fetchLatestRelease(
  opts: FetchLatestOptions = {}
): Promise<LatestRelease> {
  const source = opts.source ?? readUpdateSource()
  const now = opts.now ?? new Date()
  if (!source.repo) throw new UpdateCheckError("no_repo", t.github.noRepo)
  if (!isValidRepo(source.repo))
    throw new UpdateCheckError("bad_repo", t.github.badRepo)
  const repo = source.repo
  const { get, readJson } = githubClient(repo, source.token, opts)

  const latest = await get("/releases/latest")
  if (latest.status === 200) {
    const parsed = releaseSchema.safeParse(await readJson(latest))
    if (!parsed.success)
      throw new UpdateCheckError("bad_response", t.github.badResponse)
    const r = parsed.data
    const version = r.draft || r.prerelease ? null : versionFromTag(r.tag_name)
    if (version)
      return {
        version,
        tag: r.tag_name,
        publishedAt: isoOrNull(r.published_at),
        notes: sanitizeNotes(r.body),
        url:
          r.html_url && r.html_url.startsWith("https://github.com/")
            ? r.html_url
            : `https://github.com/${repo}/releases/tag/${r.tag_name}`,
        checkedAt: now.toISOString(),
      }
  } else if (latest.status !== 404) {
    throw await errorForStatus(latest, now)
  } else {
    await latest.body?.cancel().catch(() => {})
  }

  const tags = await get("/tags?per_page=100")
  if (tags.status === 404)
    throw new UpdateCheckError("no_release", t.github.noRelease)
  if (tags.status !== 200) throw await errorForStatus(tags, now)
  const parsedTags = tagsSchema.safeParse(await readJson(tags))
  if (!parsedTags.success)
    throw new UpdateCheckError("bad_response", t.github.badResponse)
  const best = pickLatestTag(parsedTags.data.map((x) => x.name))
  if (!best) throw new UpdateCheckError("no_release", t.github.noRelease)
  return {
    version: best.version,
    tag: best.tag,
    publishedAt: null,
    notes: "",
    url: `https://github.com/${repo}/releases/tag/${best.tag}`,
    checkedAt: now.toISOString(),
  }
}

export type UpdateCheckResult =
  | { ok: true; release: LatestRelease }
  | { ok: false; code: UpdateCheckErrorCode; message: string }

/** Fetch only (no DB): never throws. */
export async function checkLatestRelease(
  opts: FetchLatestOptions = {}
): Promise<UpdateCheckResult> {
  try {
    return { ok: true, release: await fetchLatestRelease(opts) }
  } catch (e) {
    if (e instanceof UpdateCheckError)
      return { ok: false, code: e.code, message: e.message }
    return { ok: false, code: "network", message: t.github.network }
  }
}

// ---------------------------------------------------------------------------------------------
// update_state <-> LatestRelease
// ---------------------------------------------------------------------------------------------
/** The stored latest release, or null when never checked successfully / malformed. */
export function latestFromState(s: UpdateState): LatestRelease | null {
  if (!s.latestVersion || !parseSemver(s.latestVersion) || !s.checkedAt)
    return null
  return {
    version: s.latestVersion,
    tag: s.latestTag ?? `v${s.latestVersion}`,
    publishedAt: s.publishedAt,
    notes: s.notes ?? "",
    url: s.url ?? "",
    checkedAt: s.checkedAt,
  }
}

export function checkErrorFromState(s: UpdateState): UpdateCheckFailure | null {
  return s.checkError
    ? {
        at: s.checkError.at,
        message: s.checkError.message,
        code: s.checkError.code,
      }
    : null
}

/** Next update_state after a check: success replaces the release and clears the error; failure keeps the release. */
export function nextUpdateState(
  prev: UpdateState,
  result: UpdateCheckResult,
  now = new Date()
): UpdateState {
  if (result.ok) {
    const r = result.release
    return parseSetting("update_state", {
      latestVersion: r.version,
      latestTag: r.tag,
      url: r.url,
      notes: r.notes,
      publishedAt: r.publishedAt,
      checkedAt: r.checkedAt,
      checkError: null,
    })
  }
  return parseSetting("update_state", {
    ...prev,
    checkError: {
      at: now.toISOString(),
      message: result.message.slice(0, 500),
      code: result.code,
    },
  })
}

/**
 * The stored outcome of a check finished at or after `since`: "ok", "failed" or null = not yet. Both stamps come from
 * the worker's clock (same host as the web).
 */
export function checkOutcomeSince(
  s: UpdateState,
  since: Date
): { state: "ok" } | { state: "failed"; message: string } | null {
  const at = (iso: string | null | undefined) =>
    iso ? Date.parse(iso) : Number.NaN
  const t0 = since.getTime()
  if (s.checkError && at(s.checkError.at) >= t0)
    return { state: "failed", message: s.checkError.message }
  if (s.checkedAt && at(s.checkedAt) >= t0) return { state: "ok" }
  return null
}

/**
 * Data of an on-demand `update-check` job ("Kiểm tra ngay"); the cron run has none. The actor comes from the web
 * session and is only used for the activity log.
 */
export const requestedCheckSchema = z.object({
  trigger: z.enum(["manual", "auto"]).default("manual"),
  actor: z.object({
    id: z.string().min(1).max(200),
    email: z.string().max(320),
    role: z.string().max(32).nullish(),
  }),
  requestedAt: z.string().max(40).nullish(),
})
export type RequestedCheck = z.input<typeof requestedCheckSchema>

/**
 * Body of the update-check job. Cron: ask GitHub, store update_state (no activity log). Requested: same plus ONE
 * `system.update_check` activity row in the same transaction; jobs that piled up while the worker was down reuse an
 * answer stored after their `requestedAt` (no GitHub call).
 */
export async function runUpdateCheck(
  data: unknown,
  opts: FetchLatestOptions = {}
): Promise<UpdateCheckResult & { reused?: boolean }> {
  const req = requestedCheckSchema.safeParse(data)
  const requested = req.success ? req.data : null
  const now = opts.now ?? new Date()
  if (requested?.requestedAt) {
    const since = new Date(requested.requestedAt)
    if (!Number.isNaN(since.getTime())) {
      const state = await getSetting("update_state")
      const latest = latestFromState(state)
      if (checkOutcomeSince(state, since)?.state === "ok" && latest)
        return { ok: true, release: latest, reused: true }
    }
  }
  const result = await checkLatestRelease({ ...opts, now })
  await db.transaction(async (tx) => {
    const prev = await getSetting("update_state", tx)
    await setSetting(
      tx,
      "update_state",
      nextUpdateState(prev, result, now),
      null,
      { log: false }
    )
    if (requested)
      await logActivity(tx, {
        actor: {
          id: requested.actor.id,
          email: requested.actor.email,
          role: requested.actor.role ?? null,
        },
        action: "system.update_check",
        target: { type: "system", id: null, label: null },
        status: result.ok ? "success" : "failure",
        metadata: {
          trigger: requested.trigger,
          current: runningVersion(),
          ...(result.ok
            ? { latest: result.release.version }
            : { code: result.code }),
        },
      })
  })
  return result
}

// ---------------------------------------------------------------------------------------------
// Internal keys written by the updater (raw app_settings rows, not part of SETTING_SCHEMAS)
// ---------------------------------------------------------------------------------------------
const heartbeatStored = z.object({
  at: z.string(),
  version: z.string().nullish(),
  composeProject: z.string().nullish(),
})
const drainStored = z.object({ requestId: z.string(), at: z.string() })

export interface DrainState {
  requestId: string
  at: string
}

export interface UpdaterInternals {
  heartbeat: { at: string; version: string | null } | null
  drain: DrainState | null
  workerDrained: DrainState | null
}

export async function readUpdaterInternals(
  tx: DbOrTx = db
): Promise<UpdaterInternals> {
  const rows = await tx
    .select({ key: appSettings.key, value: appSettings.value })
    .from(appSettings)
    .where(
      inArray(appSettings.key, [
        UPDATER_HEARTBEAT_KEY,
        UPDATE_DRAIN_KEY,
        WORKER_DRAINED_KEY,
      ])
    )
  const by = new Map(rows.map((r) => [r.key, r.value]))
  const hb = heartbeatStored.safeParse(by.get(UPDATER_HEARTBEAT_KEY))
  const drain = drainStored.safeParse(by.get(UPDATE_DRAIN_KEY))
  const drained = drainStored.safeParse(by.get(WORKER_DRAINED_KEY))
  return {
    heartbeat: hb.success
      ? { at: hb.data.at, version: hb.data.version ?? null }
      : null,
    drain: drain.success ? drain.data : null,
    workerDrained: drained.success ? drained.data : null,
  }
}

/**
 * A drain flag NOT refreshed for this long is an orphan (the updater refreshes it on every progress write and every
 * 5 minutes while an update runs, and clears it when the update ends): image generation must not stay paused forever.
 */
export const DRAIN_FLAG_MAX_AGE_MS = 45 * 60_000

/**
 * For the worker: the drain flag of a running update. When set, the generate-item handler should not START a new
 * generation (re-send itself with startAfter: 60 and exit) and call acknowledgeDrain once nothing runs.
 */
export async function readDrainFlag(
  tx: DbOrTx = db,
  now = new Date()
): Promise<DrainState | null> {
  const rows = await tx
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, UPDATE_DRAIN_KEY))
    .limit(1)
  const p = drainStored.safeParse(rows[0]?.value)
  if (!p.success) return null
  const at = Date.parse(p.data.at)
  if (Number.isNaN(at) || now.getTime() - at > DRAIN_FLAG_MAX_AGE_MS)
    return null
  return p.data
}

/** Worker -> updater: "no generation runs any more for this update". */
export async function acknowledgeDrain(
  requestId: string,
  tx: DbOrTx = db,
  now = new Date()
) {
  const value = { requestId, at: now.toISOString() }
  await tx
    .insert(appSettings)
    .values({ key: WORKER_DRAINED_KEY, value, updatedBy: null, updatedAt: now })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value, updatedBy: null, updatedAt: now },
    })
}
