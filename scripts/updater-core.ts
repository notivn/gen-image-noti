// Updater (pure logic): semver, .env editing, redaction, log buffer, compose-ps parsing, health decision, drain state,
// image names, signature identity, backup pruning. No DB, no docker, no process.env: testable without I/O.
// Ported from Ads-Agent-Simple scripts/updater-core.ts (v0.19.0, 9b85898), trimmed for Gen Image: release mode only
// (no source build), the two AI gateways (chatgpt-gateway / gemini-gateway compose profiles) instead of ai-*,
// drain = "no new image generation" + wait for running items. Design: .agents/references/update-system.md.
// Self-contained on purpose (no `@/` imports): the updater bundle must keep working whatever the app looks like.
import {
  chmodSync,
  chownSync,
  copyFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"

// ---------------------------------------------------------------------------------------------
// Types shared by the state machine, the pg store and the spawn wrapper
// ---------------------------------------------------------------------------------------------
export type FinalStatus = "succeeded" | "failed" | "rolled_back"
/** same set as UPDATE_REQUEST_STEPS in src/server/db/enums.ts (DB CHECK constraint) */
export type UpdateStep =
  | "drain"
  | "backup"
  | "pull"
  | "migrate"
  | "restart"
  | "healthcheck"
  | "rollback"

export const ACTION_BY_STATUS: Record<FinalStatus, string> = {
  succeeded: "system.update_succeeded",
  failed: "system.update_failed",
  rolled_back: "system.update_rolled_back",
}

export const MAX_LOG_BYTES = 64 * 1024
export const STALE_RUNNING_MINUTES = 60
/** a pending request older than this is never started (an updater that comes back after days must not run an old click) */
export const STALE_PENDING_MINUTES = 10
/** the drain flag is refreshed while ONE update runs, at most this long after its start */
export const UPDATE_DRAIN_MAX_MINUTES = 120
export const DRAIN_KEEPALIVE_MS = 5 * 60_000
/** wait for running image generations at most this long, then go on anyway (drain never fails an update) */
export const DRAIN_TIMEOUT_MS = 5 * 60_000

/** services the updater always restarts / rolls back (never caddy, db, backup, updater itself) */
export const RESTART_SERVICES = ["web", "worker"] as const

/** env variable the app + updater images bake their build version into (Dockerfile) - checked after `pull` */
export const APP_VERSION_ENV = "APP_BUILD_VERSION"

/** image repositories derived from APP_IMAGE (compose: ${APP_IMAGE}-updater, ${APP_IMAGE}-gateway-<name>) */
export const updaterImageOf = (image: string) => `${image}-updater`

/** compose profile -> service + image suffix of the gateways (docker-compose.yml); raiw = SynthID removal, GPU hosts only */
export const GATEWAYS = {
  "chatgpt-gateway": { service: "chatgpt-gateway", suffix: "-gateway-chatgpt" },
  "gemini-gateway": { service: "gemini-gateway", suffix: "-gateway-gemini" },
  "raiw-gateway": { service: "raiw-gateway", suffix: "-gateway-raiw" },
} as const
export type GatewayProfile = keyof typeof GATEWAYS
export const GATEWAY_PROFILES = Object.keys(GATEWAYS) as GatewayProfile[]
export const gatewayImageOf = (image: string, p: GatewayProfile) =>
  `${image}${GATEWAYS[p].suffix}`

/** Gateway profiles enabled by COMPOSE_PROFILES of .env (comma separated), in GATEWAY_PROFILES order. */
export function enabledGateways(envContent: string): GatewayProfile[] {
  const raw = readEnvVar(envContent, "COMPOSE_PROFILES") ?? ""
  const set = new Set(
    raw
      .split(",")
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean)
  )
  return GATEWAY_PROFILES.filter((p) => set.has(p))
}

export function gatewayServicesOf(
  profiles: readonly GatewayProfile[]
): string[] {
  return GATEWAY_PROFILES.filter((p) => profiles.includes(p)).map(
    (p) => GATEWAYS[p].service
  )
}

/** Services `docker compose up` names explicitly: web + worker + the enabled gateways. */
export function restartServices(gateways: readonly string[] = []): string[] {
  return [...RESTART_SERVICES, ...gateways]
}

/** a compose file (text) defines `service` at the `services:` level (2-space indentation) */
export function composeDefinesService(yaml: string, service: string): boolean {
  if (!/^[a-z][a-z0-9-]*$/.test(service)) return false
  return new RegExp(`^ {2}${service}:[ \\t]*(?:#.*)?\\r?$`, "m").test(yaml)
}

// ---------------------------------------------------------------------------------------------
// Image signature (cosign keyless, signed by the docker.yml workflow of the release tag)
// ---------------------------------------------------------------------------------------------
export const SIGNER_OIDC_ISSUER = "https://token.actions.githubusercontent.com"
/** .env switch to skip signature verification ("0" = off, not recommended) */
export const VERIFY_SIGNATURE_ENV = "UPDATER_VERIFY_SIGNATURE"

/** owner/name where neither part is only dots */
export function isValidRepoName(s: unknown): s is string {
  return (
    typeof s === "string" &&
    /^[A-Za-z0-9._-]{1,100}\/[A-Za-z0-9._-]{1,100}$/.test(s) &&
    s.split("/").every((p) => !/^\.+$/.test(p))
  )
}

/**
 * verify = check the cosign signature before using an image (APP_IMAGE is the GHCR image of UPDATE_REPO);
 * skip-image = APP_IMAGE is a fork / own registry or UPDATE_REPO is unknown (the release workflow's identity cannot
 * apply); skip-env = the operator set UPDATER_VERIFY_SIGNATURE=0 in .env.
 */
export function signatureMode(
  image: string,
  envContent: string
): "verify" | "skip-image" | "skip-env" {
  const repo = readEnvVar(envContent, "UPDATE_REPO")
  if (!isValidRepoName(repo) || image !== `ghcr.io/${repo.toLowerCase()}`)
    return "skip-image"
  return readEnvVar(envContent, VERIFY_SIGNATURE_ENV) === "0"
    ? "skip-env"
    : "verify"
}

/**
 * Exact certificate identity: the release workflow of `repo` run for the tag v<version>. `repo` keeps its GitHub
 * casing (the Fulcio SAN does; cosign compares case-sensitively).
 */
export function signerIdentity(repo: string, version: string): string {
  if (!isValidRepoName(repo)) throw new Error("signerIdentity: invalid repo")
  if (!parseSemver(version)) throw new Error("signerIdentity: invalid version")
  return `https://github.com/${repo}/.github/workflows/docker.yml@refs/tags/v${version}`
}

/**
 * stdout of `docker image inspect --format '{{json .RepoDigests}}' <ref>` -> distinct "sha256:<64 hex>" digests
 * recorded for repository `image` (other repositories and malformed entries are ignored).
 */
export function repoDigestsFor(json: string, image: string): string[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(json.trim() || "null")
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const out = new Set<string>()
  for (const entry of parsed) {
    if (typeof entry !== "string") continue
    const at = entry.lastIndexOf("@")
    if (at <= 0 || entry.slice(0, at) !== image) continue
    const digest = entry.slice(at + 1)
    if (/^sha256:[0-9a-f]{64}$/.test(digest)) out.add(digest)
  }
  return [...out]
}

// ---------------------------------------------------------------------------------------------
// Versions
// ---------------------------------------------------------------------------------------------
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

export function parseSemver(v: unknown): [number, number, number] | null {
  if (typeof v !== "string" || v.length > 32) return null
  const m = SEMVER_RE.exec(v)
  if (!m) return null
  const n: [number, number, number] = [Number(m[1]), Number(m[2]), Number(m[3])]
  return n.every(Number.isSafeInteger) ? n : null
}

/** Negative when a < b. Both must be valid (throws otherwise). */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a)
  const pb = parseSemver(b)
  if (!pa || !pb) throw new Error("compareSemver: invalid version")
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i]! - pb[i]!
  return 0
}

/** "v1.2.3" -> "1.2.3" (only strips one leading v). */
export function stripV(v: string): string {
  return v.startsWith("v") ? v.slice(1) : v
}

export type TargetCheck = { ok: true } | { ok: false; reason: string }

/**
 * target must be x.y.z and strictly greater than every known semver current version (the running version recorded
 * by the web app, the APP_VERSION in .env). Non-semver values ("dev", "") are ignored.
 */
export function checkTargetVersion(
  target: unknown,
  known: Array<string | null | undefined>
): TargetCheck {
  if (typeof target !== "string" || !parseSemver(target))
    return {
      ok: false,
      reason: "Phiên bản đích không hợp lệ (cần dạng 1.2.3).",
    }
  for (const k of known) {
    if (!k) continue
    const cur = stripV(k)
    if (!parseSemver(cur)) continue
    if (compareSemver(target, cur) <= 0)
      return {
        ok: false,
        reason: `Phiên bản đích ${target} không mới hơn phiên bản hiện tại ${cur}.`,
      }
  }
  return { ok: true }
}

/** Container image repository, e.g. ghcr.io/notivn/gen-image (no tag, no digest). */
export function isValidImageName(s: unknown): s is string {
  return (
    typeof s === "string" &&
    s.length <= 200 &&
    /^[a-z0-9]+(?:[._-][a-z0-9]+)*(?::\d{1,5})?(?:\/[a-z0-9]+(?:[._-][a-z0-9]+)*)+$/.test(
      s
    )
  )
}

// ---------------------------------------------------------------------------------------------
// .env editing (content in, content out) + atomic file write
// ---------------------------------------------------------------------------------------------
const ENV_VALUE_RE = /^[A-Za-z0-9._,-]{1,200}$/

function keyLineRe(key: string): RegExp {
  if (!/^[A-Z][A-Z0-9_]*$/.test(key)) throw new Error("invalid env key")
  return new RegExp(`^(\\s*(?:export\\s+)?)${key}\\s*=`)
}

/** Value of the first active `KEY=value` line (quotes stripped); null when absent or empty. */
export function readEnvVar(content: string, key: string): string | null {
  const re = keyLineRe(key)
  for (const line of content.split(/\r?\n/)) {
    if (!re.test(line)) continue
    let v = line.replace(re, "").trim()
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    )
      v = v.slice(1, -1)
    return v === "" ? null : v
  }
  return null
}

/**
 * Sets `KEY=value` (value restricted to [A-Za-z0-9._,-]) touching ONLY the lines of that key; every other byte
 * (comments, order, line endings, trailing newline) is kept. value === null removes the key's lines.
 * Absent key + value -> appended at the end.
 */
export function setEnvVar(
  content: string,
  key: string,
  value: string | null
): string {
  if (value !== null && !ENV_VALUE_RE.test(value))
    throw new Error("invalid env value")
  const re = keyLineRe(key)
  const eol = content.includes("\r\n") ? "\r\n" : "\n"
  const parts = content.split(/(\r?\n)/)
  let found = false
  const out: string[] = []
  for (let i = 0; i < parts.length; i += 2) {
    const line = parts[i]!
    const sep = parts[i + 1]
    const m = re.exec(line)
    if (!m) {
      out.push(line)
      if (sep !== undefined) out.push(sep)
      continue
    }
    if (found || value === null) continue // drop duplicates / the removed key (and its eol)
    found = true
    out.push(`${m[1]}${key}=${value}`)
    if (sep !== undefined) out.push(sep)
  }
  let result = out.join("")
  if (!found && value !== null) {
    if (result !== "" && !/\r?\n$/.test(result)) result += eol
    result += `${key}=${value}${eol}`
  }
  return result
}

/**
 * Writes `content` to `path` atomically (temp file in the same directory + rename), keeping mode and owner. Copies
 * the current file to `<path>.bak` first unless backupSuffix is null. The caller must mount the DIRECTORY (rename on a
 * single-file bind mount fails with EBUSY).
 */
export function writeFileAtomicKeepMode(
  path: string,
  content: string,
  opts: { backupSuffix?: string | null } = {}
): void {
  const st = statSync(path)
  const mode = st.mode & 0o777
  const suffix = opts.backupSuffix === undefined ? ".bak" : opts.backupSuffix
  if (suffix) {
    const bak = path + suffix
    copyFileSync(path, bak)
    tryOwner(bak, st.uid, st.gid, mode)
  }
  const tmp = `${path}.tmp-${process.pid}`
  try {
    writeFileSync(tmp, content, { mode })
    tryOwner(tmp, st.uid, st.gid, mode)
    renameSync(tmp, path)
  } catch (e) {
    try {
      unlinkSync(tmp)
    } catch {
      /* no temp file */
    }
    throw e
  }
}

function tryOwner(p: string, uid: number, gid: number, mode: number) {
  try {
    chmodSync(p, mode)
  } catch {
    /* e.g. Windows */
  }
  try {
    chownSync(p, uid, gid)
  } catch {
    /* not permitted (not root) - mode is still right */
  }
}

// ---------------------------------------------------------------------------------------------
// Redaction: nothing from .env or a token may ever reach the DB log
// ---------------------------------------------------------------------------------------------
const SECRET_ENV_KEY =
  /(PASSWORD|PASSWD|SECRET|TOKEN|KEY|KEYS|DATABASE_URL|CREDENTIAL|COOKIE)/i

/** Values worth masking verbatim: every secret-looking variable of .env (+ pieces of ENCRYPTION_KEYS / DATABASE_URL). */
export function collectSecretValues(envContent: string): string[] {
  const out = new Set<string>()
  for (const raw of envContent.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(raw)
    if (!m || !SECRET_ENV_KEY.test(m[1]!)) continue
    let v = m[2]!.trim()
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    )
      v = v.slice(1, -1)
    if (v.length < 6) continue
    out.add(v)
    if (m[1] === "ENCRYPTION_KEYS" || m[1] === "DATABASE_URL") {
      for (const piece of v.split(/[,:@/]/))
        if (piece.length >= 8) out.add(piece)
    }
  }
  // longest first so a long secret is masked before any of its own substrings
  return [...out].sort((a, b) => b.length - a.length)
}

const SECRET_ASSIGN =
  /(\b[A-Za-z0-9_]*(?:PASSWORD|PASSWD|SECRET|TOKEN|KEYS?|DATABASE_URL|CREDENTIAL|COOKIE)[A-Za-z0-9_]*\s*[=:]\s*)("[^"\r\n]*"|'[^'\r\n]*'|[^\s"',;]+)/gi

const TOKEN_PATTERNS: Array<[RegExp, string]> = [
  [/\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/g, "sk-…[redacted]"],
  [/\bAIza[0-9A-Za-z_-]{35}/g, "AIza…[redacted]"],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[redacted-jwt]"],
  [/(__Secure-[13]PSID(?:TS|CC)?=)[^;\s]+/g, "$1[redacted]"],
  [/\b(?:ghp|gho|ghs|ghu|ghr)_[A-Za-z0-9]{20,}/g, "gh…[redacted]"],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, "github_pat_…[redacted]"],
]

export function makeRedactor(
  secretValues: string[] = []
): (s: string) => string {
  const secrets = secretValues.filter((s) => s.length >= 6)
  return (input: string) => {
    let s = input
    for (const secret of secrets)
      if (s.includes(secret)) s = s.split(secret).join("[redacted]")
    s = s.replace(
      /(\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:)[^\s/@]+@/gi,
      "$1[redacted]@"
    )
    s = s.replace(SECRET_ASSIGN, "$1[redacted]")
    for (const [re, rep] of TOKEN_PATTERNS) s = s.replace(re, rep)
    s = s.replace(/\b(Authorization:\s*)\S+(?:\s+\S+)?/gi, "$1[redacted]")
    return s
  }
}

/** Rolling text buffer: keeps the last MAX_LOG_BYTES (UTF-8) of already-redacted lines. */
export class LogBuffer {
  private lines: string[] = []
  private bytes = 0
  constructor(
    private readonly redact: (s: string) => string,
    private readonly maxBytes = MAX_LOG_BYTES
  ) {}

  add(line: string): void {
    const clean = this.redact(line.replace(/\r$/, "")).slice(0, 4000)
    this.lines.push(clean)
    this.bytes += Buffer.byteLength(clean) + 1
    while (this.bytes > this.maxBytes && this.lines.length > 1)
      this.bytes -= Buffer.byteLength(this.lines.shift()!) + 1
  }

  /** `[HH:MM:SS] ` stamped note from the updater itself */
  note(text: string, at = new Date()): void {
    this.add(`[${at.toISOString().slice(11, 19)}] ${text}`)
  }

  tail(): string {
    let text = this.lines.join("\n")
    while (Buffer.byteLength(text) > this.maxBytes)
      text = text.slice(Math.max(1, text.length - this.maxBytes))
    return text
  }
}

// ---------------------------------------------------------------------------------------------
// docker compose ps -> health decision
// ---------------------------------------------------------------------------------------------
export interface PsEntry {
  Service?: string
  State?: string
  Health?: string
  ExitCode?: number
  Image?: string
}

/** `docker compose ps --format json` prints a JSON array (old) or one JSON object per line (compose >= 2.21). */
export function parseComposePs(stdout: string): PsEntry[] {
  const text = stdout.trim()
  if (!text) return []
  try {
    const parsed: unknown = JSON.parse(text)
    return (Array.isArray(parsed) ? parsed : [parsed]).filter(
      (x): x is PsEntry => !!x && typeof x === "object"
    )
  } catch {
    const out: PsEntry[] = []
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim()
      if (!t.startsWith("{")) continue
      try {
        out.push(JSON.parse(t) as PsEntry)
      } catch {
        /* skip a broken line */
      }
    }
    return out
  }
}

export type HealthVerdict =
  | { state: "ready" }
  | { state: "pending"; detail: string; restarting?: boolean }
  | { state: "failed"; detail: string }

/** services that must report Docker health "healthy" (they have a healthcheck in docker-compose.yml) */
const MUST_BE_HEALTHY = new Set<string>([
  "web",
  ...GATEWAY_PROFILES.map((p) => GATEWAYS[p].service),
])

/**
 * Every service must be running (web + gateways also healthy). `expectedTags` maps a service to the image tag it must
 * run (the app services run `:<version>`); `failed` = no point waiting, `pending` = keep polling until the deadline.
 */
export function evaluateHealth(
  entries: PsEntry[],
  services: readonly string[],
  expectedTag: string | null
): HealthVerdict {
  for (const name of services) {
    const e = entries.find((x) => x.Service === name)
    if (!e) return { state: "pending", detail: `chưa thấy container ${name}` }
    const state = (e.State ?? "").toLowerCase()
    if (state === "exited" || state === "dead")
      return {
        state: "failed",
        detail: `${name} đã dừng (exit code ${e.ExitCode ?? "?"})`,
      }
    if (state === "restarting")
      return {
        state: "pending",
        detail: `${name} đang khởi động lại liên tục`,
        restarting: true,
      }
    if (state !== "running")
      return {
        state: "pending",
        detail: `${name} đang ở trạng thái ${state || "không rõ"}`,
      }
    if (expectedTag && !(e.Image ?? "").endsWith(`:${expectedTag}`))
      return {
        state: "pending",
        detail: `${name} chưa chạy image ${expectedTag}`,
      }
    const health = (e.Health ?? "").toLowerCase()
    if (MUST_BE_HEALTHY.has(name)) {
      if (health === "unhealthy")
        return { state: "failed", detail: `${name} báo unhealthy` }
      if (health && health !== "healthy")
        return { state: "pending", detail: `${name} healthcheck: ${health}` }
    }
  }
  return { state: "ready" }
}

// ---------------------------------------------------------------------------------------------
// Drain: app_settings.update_drain = {requestId, at} set by the updater; the worker stops starting new image
// generations (src/server/updates/drain.ts) and may answer worker_drained = {requestId, at}. The updater also counts
// the generation items still running: 0 = drained even when the worker never answers.
// ---------------------------------------------------------------------------------------------
export interface DrainSnapshot {
  /** raw app_settings.worker_drained value (null when absent) */
  drained: unknown
  /** generation_items currently `generating` or `processing` (null = could not count) */
  busyItems: number | null
}

function strField(v: unknown, field: string): string | null {
  if (!v || typeof v !== "object") return null
  const x = (v as Record<string, unknown>)[field]
  return typeof x === "string" ? x : null
}

export type DrainVerdict = "drained" | "idle" | "waiting"

/**
 * drained = the worker acknowledged THIS request; idle = no generation is running (nothing to wait for);
 * waiting = keep polling (until DRAIN_TIMEOUT_MS, then the update goes on anyway).
 */
export function evaluateDrain(
  s: DrainSnapshot,
  requestId: string
): DrainVerdict {
  if (strField(s.drained, "requestId") === requestId) return "drained"
  if (s.busyItems === 0) return "idle"
  return "waiting"
}

// ---------------------------------------------------------------------------------------------
// Backups (pre-update DB dump) + disk hygiene after a successful update
// ---------------------------------------------------------------------------------------------
function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`
}

/** pre-update-20261003-101500.dump (UTC) */
export function backupFileName(d: Date): string {
  return `pre-update-${stamp(d)}.dump`
}

/** pre-update backups kept after a successful update */
export const KEEP_UPDATE_BACKUPS = 3
const PRE_UPDATE_RE = /^pre-update-(\d{8}-\d{6})\.dump(\.partial)?$/

/**
 * Files of backups/ to delete: every pre-update dump except the `keep` newest, plus leftover `.partial` files.
 * Daily backups (genimage_*.dump, media_*.tar.gz - pruned by the backup service) and manual files are never selected.
 */
export function selectOldUpdateBackups(
  names: string[],
  keep = KEEP_UPDATE_BACKUPS
): string[] {
  const parsed = names
    .map((n) => ({ n, m: PRE_UPDATE_RE.exec(n) }))
    .filter((x): x is { n: string; m: RegExpExecArray } => !!x.m)
  const stamps = [
    ...new Set(parsed.filter((x) => !x.m[2]).map((x) => x.m[1]!)),
  ].sort((a, b) => b.localeCompare(a))
  const kept = new Set(stamps.slice(0, Math.max(0, keep)))
  return parsed
    .filter((x) => x.m[2] || !kept.has(x.m[1]!))
    .map((x) => x.n)
    .sort()
}

const VERSION_TAG_RE = /^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/

/** Version-looking image tags other than `keep` (target, previous = rollback target, the updater's own version). */
export function selectOldImageTags(tags: string[], keep: string[]): string[] {
  const keepSet = new Set(keep.filter(Boolean).map(stripV))
  return [
    ...new Set(
      tags
        .map((t) => t.trim())
        .filter((t) => VERSION_TAG_RE.test(t) && !keepSet.has(stripV(t)))
    ),
  ].sort()
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

/** Short, single-line, redacted text for the `message` column. */
export function shortMessage(s: string, redact: (x: string) => string): string {
  return redact(s).replace(/\s+/g, " ").trim().slice(0, 500)
}

/**
 * Last output lines of a failed `docker pull` / `docker compose` -> ONE actionable Vietnamese sentence (the raw lines
 * stay in the log). null = nothing recognisable.
 */
export function explainDockerFailure(lines: string[]): string | null {
  const text = lines.join("\n")
  if (
    /\b(denied|unauthorized|authentication required|no basic auth credentials|insufficient_scope)\b/i.test(
      text
    )
  )
    return "GHCR từ chối quyền tải image. Đăng nhập lại GHCR trên máy chủ bằng token có quyền read:packages (docker --config /root/.docker-gen-image login ghcr.io), rồi bấm Cập nhật lại"
  if (
    /manifest unknown|manifest for .* not found|not found: manifest/i.test(text)
  )
    return "GHCR chưa có phiên bản này: bản phát hành có thể chưa build xong, đợi vài phút rồi bấm Kiểm tra ngay"
  if (/toomanyrequests|rate limit/i.test(text))
    return "GHCR đang giới hạn số lần tải: đợi vài phút rồi bấm Cập nhật lại"
  if (/no space left on device/i.test(text))
    return "Máy chủ hết dung lượng ổ đĩa: dọn bớt (docker image prune, xoá bản sao lưu cũ trong backups/) rồi bấm Cập nhật lại"
  if (
    /no such host|i\/o timeout|dial tcp|tls handshake|connection refused|network is unreachable|temporary failure in name resolution/i.test(
      text
    )
  )
    return "Máy chủ không kết nối được tới ghcr.io: kiểm tra Internet, DNS và tường lửa rồi bấm Cập nhật lại"
  return null
}

/** Last meaningful output line (redacted by the caller), capped for the `message` column. */
export function lastOutputLine(lines: string[]): string | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!.trim()
    if (l && !l.startsWith("$ "))
      return l.length > 180 ? `${l.slice(0, 180)}…` : l
  }
  return null
}
