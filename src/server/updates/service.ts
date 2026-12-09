// Update service of the web app (update-system.md): status snapshot for /settings/updates + GET /api/updates/status,
// "Kiểm tra ngay" (enqueues the worker's update-check job and waits for its answer) and "Cập nhật ngay" (re-auth, then
// ONE pending system_update_requests row the updater sidecar picks up). The web never calls GitHub or docker.
// Ported from Ads-Agent-Simple src/server/updates/service.ts (v0.19.0, 9b85898): release mode only.
import "server-only"

import { and, desc, eq, inArray, lt } from "drizzle-orm"

import { updates as t } from "@/lib/i18n/vi/updates"
import {
  UPDATE_STEPS,
  UPDATER_ONLINE_WINDOW_MS,
  type UpdateBlockReason,
  type UpdateRequestStatus,
  type UpdateRequestView,
  type UpdateStatus,
  type UpdateStepName,
} from "@/lib/update-types"
import { isNewerVersion, parseSemver } from "@/lib/version"
import { actorOf, logActivity } from "@/server/audit/activity"
import { UserFacingError } from "@/server/auth/errors"
import { consumeQuota } from "@/server/auth/quota"
import {
  withReauth,
  type ReauthActor,
  type ReauthVerifier,
} from "@/server/auth/reauth"
import { db, type DbOrTx, type Tx } from "@/server/db"
import { systemUpdateRequests, user } from "@/server/db/schema"
import { sendJob } from "@/server/jobs/boss"
import { JOB_NAMES } from "@/server/jobs/names"
import { getSetting } from "@/server/settings/app-settings"

import {
  checkErrorFromState,
  checkOutcomeSince,
  latestFromState,
  readUpdaterInternals,
  runningVersion,
  type RequestedCheck,
} from "./check"

/** A `pending` row nobody claimed for this long means no updater is working: it stops blocking new requests. */
export const STALE_PENDING_MS = 10 * 60_000
/** "Kiểm tra ngay": 6 per minute and user (GitHub quota). */
const CHECK_QUOTA_MAX = 6
const CHECK_QUOTA_WINDOW_MS = 60_000
/** "Kiểm tra ngay" waits this long for the worker's answer */
export const CHECK_WAIT_MS = 15_000
const CHECK_POLL_MS = 500

export type UpdateServiceErrorCode =
  | "forbidden"
  | "invalid_target"
  | "no_update"
  | "dev_build"
  | "target_mismatch"
  | "busy"
  | "updater_offline"
  | "throttled"

export class UpdateServiceError extends UserFacingError {
  constructor(
    public readonly code: UpdateServiceErrorCode,
    message: string
  ) {
    super(message)
    this.name = "UpdateServiceError"
  }
}

export type UpdateActor = ReauthActor

function assertAdmin(actor: Pick<UpdateActor, "role">): void {
  if (actor.role !== "admin")
    throw new UpdateServiceError("forbidden", t.errors.forbidden)
}

/** Heartbeat younger than 90 s = updater online (a few seconds of clock skew tolerated). */
export function isUpdaterOnline(
  heartbeatAt: string | null | undefined,
  now: Date
): boolean {
  if (!heartbeatAt) return false
  const at = Date.parse(heartbeatAt)
  if (Number.isNaN(at)) return false
  const age = now.getTime() - at
  return age >= -5_000 && age < UPDATER_ONLINE_WINDOW_MS
}

/** Does this request block a new one? (running always does; a pending one only while it is young.) */
export function isBlockingRequest(
  r: Pick<UpdateRequestView, "status" | "createdAt">,
  now: Date
): boolean {
  if (r.status === "running") return true
  if (r.status !== "pending") return false
  return now.getTime() - Date.parse(r.createdAt) < STALE_PENDING_MS
}

export function deriveBlockReason(input: {
  currentIsRelease: boolean
  hasUpdate: boolean
  active: Pick<UpdateRequestView, "status" | "createdAt"> | null
  updaterOnline: boolean
  now: Date
}): UpdateBlockReason | null {
  if (!input.currentIsRelease) return "dev_build"
  if (input.active && isBlockingRequest(input.active, input.now)) return "busy"
  if (!input.hasUpdate) return "no_update"
  if (!input.updaterOnline) return "updater_offline"
  return null
}

/**
 * Manual update on the server when the updater is offline: the host CLI does backup -> pull -> migrate -> restart.
 * `version` is validated (strict x.y.z) so nothing else can end up in the command. Throws for a non-semver version.
 */
export function manualUpdateCommands(version: string): string[] {
  if (!parseSemver(version))
    throw new UpdateServiceError("invalid_target", t.errors.invalidTarget)
  return [`sudo gen-image update ${version}`, "sudo gen-image update-status"]
}

function isStep(v: string | null): v is UpdateStepName {
  return (
    v === "rollback" ||
    (v !== null && (UPDATE_STEPS as readonly string[]).includes(v))
  )
}

type RequestRow = Pick<
  typeof systemUpdateRequests.$inferSelect,
  | "id"
  | "fromVersion"
  | "targetVersion"
  | "status"
  | "step"
  | "message"
  | "createdAt"
  | "startedAt"
  | "finishedAt"
>

export function toRequestView(
  row: RequestRow,
  requestedByEmail: string | null
): UpdateRequestView {
  return {
    id: row.id,
    fromVersion: row.fromVersion,
    targetVersion: row.targetVersion,
    status: row.status as UpdateRequestStatus,
    step: isStep(row.step) ? row.step : null,
    message: row.message,
    requestedBy: requestedByEmail,
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    finishedAt: row.finishedAt?.toISOString() ?? null,
  }
}

/** Aggregated state for /settings/updates and GET /api/updates/status. Admin only (re-checked here). */
export async function getUpdateStatus(
  actor: Pick<UpdateActor, "role">,
  now: Date = new Date()
): Promise<UpdateStatus> {
  assertAdmin(actor)
  const current = runningVersion()
  const currentIsRelease = parseSemver(current) !== null
  const [state, internals, rows] = await Promise.all([
    getSetting("update_state"),
    readUpdaterInternals(),
    db
      .select({
        id: systemUpdateRequests.id,
        fromVersion: systemUpdateRequests.fromVersion,
        targetVersion: systemUpdateRequests.targetVersion,
        status: systemUpdateRequests.status,
        step: systemUpdateRequests.step,
        message: systemUpdateRequests.message,
        log: systemUpdateRequests.log,
        createdAt: systemUpdateRequests.createdAt,
        startedAt: systemUpdateRequests.startedAt,
        finishedAt: systemUpdateRequests.finishedAt,
        email: user.email,
      })
      .from(systemUpdateRequests)
      .leftJoin(user, eq(user.id, systemUpdateRequests.requestedBy))
      .orderBy(desc(systemUpdateRequests.createdAt))
      .limit(10),
  ])
  const history = rows.map(({ email, log: _log, ...r }) =>
    toRequestView(r, email)
  )
  const openIdx = history.findIndex(
    (h) => h.status === "pending" || h.status === "running"
  )
  const active =
    openIdx >= 0
      ? { ...history[openIdx]!, log: rows[openIdx]!.log ?? null }
      : null
  const latest = latestFromState(state)
  const hasUpdate =
    currentIsRelease && !!latest && isNewerVersion(latest.version, current)
  const updaterOnline = isUpdaterOnline(internals.heartbeat?.at, now)
  return {
    current,
    source: "release",
    currentIsRelease,
    latest,
    hasUpdate,
    checkError: checkErrorFromState(state),
    updater: {
      online: updaterOnline,
      lastSeenAt: internals.heartbeat?.at ?? null,
      version: internals.heartbeat?.version ?? null,
    },
    active,
    history,
    blockReason: deriveBlockReason({
      currentIsRelease,
      hasUpdate,
      active,
      updaterOnline,
      now,
    }),
    manualCommands:
      hasUpdate && latest ? manualUpdateCommands(latest.version) : null,
    serverTime: now.toISOString(),
  }
}

export interface CheckNowResult {
  /** null = GitHub answered; otherwise the friendly reason */
  error: string | null
}

/**
 * "Kiểm tra ngay": the web never talks to GitHub (no token): it enqueues an on-demand update-check job for the worker,
 * which asks GitHub, stores update_state and logs `system.update_check`; the web waits up to CHECK_WAIT_MS for the
 * stored answer. Rate limited per user (6/min).
 */
export async function checkForUpdatesNow(
  actor: UpdateActor,
  opts: {
    now?: Date
    send?: (data: RequestedCheck) => Promise<unknown>
    sleep?: (ms: number) => Promise<void>
    waitMs?: number
  } = {}
): Promise<CheckNowResult> {
  assertAdmin(actor)
  const now = opts.now ?? new Date()
  const quota = await consumeQuota(
    "update-check",
    actor.id,
    CHECK_QUOTA_MAX,
    CHECK_QUOTA_WINDOW_MS,
    now.getTime()
  )
  if (!quota.allowed)
    throw new UpdateServiceError(
      "throttled",
      t.errors.checkThrottled(quota.retryAfterSec)
    )
  const data: RequestedCheck = {
    trigger: "manual",
    actor: { id: actor.id, email: actor.email, role: actor.role ?? null },
    requestedAt: now.toISOString(),
  }
  const send =
    opts.send ?? ((d: RequestedCheck) => sendJob(JOB_NAMES.updateCheck, d))
  try {
    await send(data)
  } catch {
    await db.transaction((tx) =>
      logActivity(tx, {
        actor: actorOf(actor),
        action: "system.update_check",
        target: { type: "system", id: null, label: null },
        status: "failure",
        metadata: { code: "queue_failed", current: runningVersion() },
      })
    )
    return { error: t.errors.checkQueueFailed }
  }
  const sleep =
    opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)))
  const waitMs = opts.waitMs ?? CHECK_WAIT_MS
  const started = Date.now()
  for (;;) {
    const outcome = checkOutcomeSince(await getSetting("update_state"), now)
    if (outcome)
      return { error: outcome.state === "failed" ? outcome.message : null }
    if (Date.now() - started >= waitMs)
      return { error: t.errors.checkNotAnswered }
    await sleep(CHECK_POLL_MS)
  }
}

function parseTarget(raw: unknown): string {
  if (typeof raw !== "string" || !parseSemver(raw))
    throw new UpdateServiceError("invalid_target", t.errors.invalidTarget)
  return raw
}

/**
 * Everything that must hold to enqueue an update; run before the password check (precise error first) and again in
 * the transaction. The target must EQUAL the release the SERVER stored (never trust the client's string).
 */
export async function assertCanRequestUpdate(
  tx: DbOrTx,
  target: string,
  now: Date
): Promise<{ current: string }> {
  const current = runningVersion()
  if (!parseSemver(current))
    throw new UpdateServiceError("dev_build", t.errors.devBuild)
  const latest = latestFromState(await getSetting("update_state", tx))
  if (!latest || !isNewerVersion(latest.version, current))
    throw new UpdateServiceError("no_update", t.errors.noUpdate)
  if (latest.version !== target)
    throw new UpdateServiceError("target_mismatch", t.errors.targetMismatch)
  const open = await tx
    .select({
      status: systemUpdateRequests.status,
      createdAt: systemUpdateRequests.createdAt,
    })
    .from(systemUpdateRequests)
    .where(inArray(systemUpdateRequests.status, ["pending", "running"]))
    .limit(1)
  if (
    open[0] &&
    isBlockingRequest(
      {
        status: open[0].status as UpdateRequestStatus,
        createdAt: open[0].createdAt.toISOString(),
      },
      now
    )
  )
    throw new UpdateServiceError("busy", t.errors.busy)
  const internals = await readUpdaterInternals(tx)
  if (!isUpdaterOnline(internals.heartbeat?.at, now))
    throw new UpdateServiceError("updater_offline", t.errors.updaterOffline)
  return { current }
}

/** Close pending requests nobody claimed for STALE_PENDING_MS (no updater was running) so they stop blocking. */
async function expireStalePending(tx: Tx, now: Date): Promise<void> {
  await tx
    .update(systemUpdateRequests)
    .set({ status: "failed", message: t.errors.staleExpired, finishedAt: now })
    .where(
      and(
        eq(systemUpdateRequests.status, "pending"),
        lt(
          systemUpdateRequests.createdAt,
          new Date(now.getTime() - STALE_PENDING_MS)
        )
      )
    )
}

function isUniqueViolation(e: unknown): boolean {
  for (let cur: unknown = e, i = 0; cur && i < 5; i++) {
    if ((cur as { code?: unknown }).code === "23505") return true
    cur = (cur as { cause?: unknown }).cause
  }
  return false
}

export interface RequestUpdateResult {
  id: string
  fromVersion: string
  targetVersion: string
}

/**
 * Enqueue an update to `input.targetVersion`: admin; target = the stored latest release; re-auth (password + TOTP when
 * enabled) through `withReauth`; one open request at a time (partial unique index); `system.update_requested` logged
 * in the same transaction as the insert.
 */
export async function requestUpdate(
  actor: UpdateActor,
  input: { targetVersion: unknown },
  verify: ReauthVerifier,
  opts: {
    sessionId?: string
    now?: Date
    ip?: string | null
    userAgent?: string | null
  } = {}
): Promise<RequestUpdateResult> {
  assertAdmin(actor)
  const target = parseTarget(input.targetVersion)
  const now = opts.now ?? new Date()
  await assertCanRequestUpdate(db, target, now)
  return withReauth(
    actor,
    {
      action: "system.update_requested",
      target: { type: "system", id: null, label: `v${target}` },
      metadata: { target },
    },
    verify,
    async (tx) => {
      await expireStalePending(tx, now)
      const { current } = await assertCanRequestUpdate(tx, target, now)
      let row: { id: string }
      try {
        const inserted = await tx
          .insert(systemUpdateRequests)
          .values({
            fromVersion: current,
            targetVersion: target,
            status: "pending",
            requestedBy: actor.id,
          })
          .returning({ id: systemUpdateRequests.id })
        row = inserted[0]!
      } catch (e) {
        if (isUniqueViolation(e))
          throw new UpdateServiceError("busy", t.errors.busy)
        throw e
      }
      await logActivity(tx, {
        actor: actorOf(actor),
        action: "system.update_requested",
        target: {
          type: "system_update",
          id: row.id,
          label: `v${current} -> v${target}`,
        },
        metadata: { from: current, target },
        ip: opts.ip ?? null,
        userAgent: opts.userAgent ?? null,
      })
      return { id: row.id, fromVersion: current, targetVersion: target }
    },
    { sessionId: opts.sessionId }
  )
}
