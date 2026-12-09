// Updater (state machine): drain -> backup (DB) -> pull (app image + enabled gateway images, version + signature) ->
// migrate -> write APP_VERSION -> up web/worker/gateways -> healthcheck, rollback to the previous APP_VERSION on a
// failure after the swap. All effects go through injected deps (exec / store / files / sleep / now) so the whole flow
// is tested with fakes (updater-run.test.ts).
// Safety rules (update-system.md): the running web/worker are untouched until migrate succeeded; every external
// command is spawn(args[]) with values validated here, nothing from the DB is concatenated into a shell string; the log
// tail is redacted before it is stored. Images of the release repo must carry the cosign signature of the release
// workflow for the exact tag before they are used. Drain never fails an update.
// Ported from Ads-Agent-Simple scripts/updater-run.ts (v0.19.0, 9b85898): release mode only (no source build), the
// optional ai-* services replaced by the chatgpt-gateway / gemini-gateway profiles, no legacy gateway retirement.
import { posix as path } from "node:path"

import {
  APP_VERSION_ENV,
  KEEP_UPDATE_BACKUPS,
  LogBuffer,
  SIGNER_OIDC_ISSUER,
  VERIFY_SIGNATURE_ENV,
  backupFileName,
  checkTargetVersion,
  collectSecretValues,
  composeDefinesService,
  enabledGateways,
  evaluateDrain,
  evaluateHealth,
  explainDockerFailure,
  formatBytes,
  gatewayImageOf,
  gatewayServicesOf,
  lastOutputLine,
  makeRedactor,
  parseComposePs,
  readEnvVar,
  repoDigestsFor,
  restartServices,
  selectOldImageTags,
  selectOldUpdateBackups,
  setEnvVar,
  shortMessage,
  signatureMode,
  signerIdentity,
  updaterImageOf,
  type FinalStatus,
  type GatewayProfile,
  type UpdateStep,
} from "./updater-core"
import type { Exec, ExecResult } from "./updater-exec"
import type { Store, UpdateRequest } from "./updater-store"

export interface UpdaterConfig {
  /** Absolute project path ON THE HOST; the container mounts it at the SAME path (compose resolves bind mounts on the host). */
  projectDir: string
  /** image repository without tag, e.g. ghcr.io/notivn/gen-image (updater = <image>-updater) */
  image: string
  composeProject: string
  dbService: string
  pgUser: string
  pgDb: string
  /** Complete env for child processes (allow-list). Never contains APP_VERSION or secrets. */
  baseEnv: Record<string, string>
  /** this updater's own build version */
  ownVersion: string
  timeouts: {
    drainMs: number
    backupMs: number
    pullMs: number
    migrateMs: number
    restartMs: number
    healthMs: number
    /** services must stay ready this long before the update counts as healthy */
    stableMs: number
    pollMs: number
  }
}

export interface RunFiles {
  readEnv(): string
  /** atomic, keeps mode/owner; keepBackup=true copies the previous file to .env.bak first */
  writeEnv(content: string, keepBackup: boolean): void
  mkdirp(dir: string): void
  size(file: string): number
  remove(file: string): void
  rename(from: string, to: string): void
  list?(dir: string): string[]
  /** docker-compose.yml of the project (which gateway services it defines); absent = all enabled are taken as defined */
  readCompose?(): string
}

export interface RunDeps {
  cfg: UpdaterConfig
  exec: Exec
  store: Pick<Store, "progress" | "finish" | "setDrain" | "readDrain">
  files: RunFiles
  sleep(ms: number): Promise<void>
  now(): number
}

/** Vietnamese step labels (same wording as the web UI, src/lib/i18n/vi/updates.ts) */
export const STEP_LABEL: Record<UpdateStep, string> = {
  drain: "Tạm dừng tạo ảnh mới",
  backup: "Sao lưu cơ sở dữ liệu",
  pull: "Tải bản mới",
  migrate: "Cập nhật cơ sở dữ liệu",
  restart: "Khởi động lại ứng dụng",
  healthcheck: "Kiểm tra hoạt động",
  rollback: "Quay về bản cũ",
}

class StepError extends Error {
  constructor(
    readonly step: UpdateStep | null,
    readonly reason: string
  ) {
    super(reason)
  }
}

type RunResult = ExecResult & { tail: string[] }

function describe(r: ExecResult & { tail?: string[] }): string {
  if (r.timedOut) return "quá thời gian chờ"
  if (r.error) return `không chạy được lệnh (${r.error})`
  const last = lastOutputLine(r.tail ?? [])
  return last
    ? `lệnh thoát với mã ${r.code}: ${last}`
    : `lệnh thoát với mã ${r.code}`
}

const ok = (r: ExecResult) => r.code === 0 && !r.timedOut && !r.error

export function composeArgs(
  cfg: Pick<UpdaterConfig, "projectDir">,
  ...rest: string[]
): string[] {
  return [
    "compose",
    "--project-directory",
    cfg.projectDir,
    "-f",
    path.join(cfg.projectDir, "docker-compose.yml"),
    ...rest,
  ]
}

// ---------------------------------------------------------------------------------------------
// Image signature (cosign keyless; needs egress to ghcr.io + Sigstore)
// ---------------------------------------------------------------------------------------------
export const COSIGN_TIMEOUT_MS = 180_000
/** cosign's TUF cache: /tmp is a tmpfs (the rootfs is read-only) */
export const COSIGN_TUF_ROOT = "/tmp/sigstore-tuf"
export const COSIGN_MISSING = "cosign_missing"

type CmdRunner = (
  cmd: "docker" | "cosign",
  label: string,
  args: string[],
  timeoutMs: number,
  extra: { env?: Record<string, string>; capture?: boolean; quiet?: boolean }
) => Promise<ExecResult & { tail?: string[] }>

/**
 * The already pulled `<repo>:<version>` must have a registry digest whose cosign signature was made by the docker.yml
 * workflow of `signerRepo` for the tag v<version>. null = verified, otherwise a short reason. Later compose commands
 * use the local tag, so a tag moved on the registry after this check cannot change what runs.
 */
export async function verifyImageSignature(
  runCmd: CmdRunner,
  repo: string,
  version: string,
  signerRepo: string
): Promise<string | null> {
  const ref = `${repo}:${version}`
  const insp = await runCmd(
    "docker",
    `image inspect ${ref} (RepoDigests)`,
    ["image", "inspect", "--format", "{{json .RepoDigests}}", ref],
    60_000,
    { capture: true, quiet: true }
  )
  if (!ok(insp)) return `không đọc được digest của image (${describe(insp)})`
  const digests = repoDigestsFor(insp.stdout ?? "", repo)
  if (digests.length === 0) return "image không có digest của registry"
  let last: ExecResult & { tail?: string[] } = insp
  for (const digest of digests) {
    const target = `${repo}@${digest}`
    last = await runCmd(
      "cosign",
      `verify ${target}`,
      [
        "verify",
        "--certificate-identity",
        signerIdentity(signerRepo, version),
        "--certificate-oidc-issuer",
        SIGNER_OIDC_ISSUER,
        target,
      ],
      COSIGN_TIMEOUT_MS,
      { env: { TUF_ROOT: COSIGN_TUF_ROOT }, capture: true, quiet: true }
    )
    if (ok(last)) return null
    if (last.error && /ENOENT/.test(last.error)) return COSIGN_MISSING
  }
  return describe(last)
}

function signatureFailure(ref: string, version: string): string {
  return (
    `không xác minh được chữ ký số của image ${ref} (image không do GitHub Actions của kho phát hành ký cho tag v${version}, ` +
    `hoặc máy chủ không kết nối được tới Sigstore). Bỏ qua (không khuyến nghị): thêm ${VERIFY_SIGNATURE_ENV}=0 vào .env rồi bấm Cập nhật lại`
  )
}

const SKIP_NOTE = {
  "skip-image":
    "Bỏ qua xác minh chữ ký số: APP_IMAGE không phải image GHCR của UPDATE_REPO (bản fork / registry riêng)",
  "skip-env": `Bỏ qua xác minh chữ ký số: ${VERIFY_SIGNATURE_ENV}=0 trong .env (không khuyến nghị)`,
} as const

/** Runs one update request to its final state and records it (store.finish). Never throws for expected failures. */
export async function runUpdate(
  req: UpdateRequest,
  d: RunDeps
): Promise<FinalStatus> {
  const { cfg } = d
  const t0 = d.now()
  let envContent = ""
  let envReadError = false
  try {
    envContent = d.files.readEnv()
  } catch {
    envReadError = true
  }
  const redact = makeRedactor(collectSecretValues(envContent))
  const log = new LogBuffer(redact)
  let lastFlush = 0
  const flush = (force = false) => {
    const n = d.now()
    if (!force && n - lastFlush < 2000) return
    lastFlush = n
    void d.store.progress(req.id, { log: log.tail() }).catch(() => {})
  }
  const note = (text: string) => log.note(text, new Date(d.now()))
  const setStep = async (step: UpdateStep, message: string) => {
    note(message)
    lastFlush = d.now()
    await d.store
      .progress(req.id, { step, message, log: log.tail() })
      .catch(() => {})
  }
  const run = async (
    label: string,
    args: string[],
    timeoutMs: number,
    extra: {
      cmd?: "docker" | "cosign"
      env?: Record<string, string>
      stdoutFile?: string
      stdinFile?: string
      capture?: boolean
      quiet?: boolean
    } = {}
  ): Promise<RunResult> => {
    const cmd = extra.cmd ?? "docker"
    note(`$ ${cmd} ${label}`)
    const tail: string[] = []
    const r = await d.exec(cmd, args, {
      env: { ...cfg.baseEnv, ...extra.env },
      cwd: cfg.projectDir,
      timeoutMs,
      stdoutFile: extra.stdoutFile,
      stdinFile: extra.stdinFile,
      capture: extra.capture,
      onLine: (line, stream) => {
        if (extra.quiet && stream === "stdout") return
        log.add(line)
        tail.push(redact(line))
        if (tail.length > 8) tail.shift()
        flush()
      },
    })
    return { ...r, tail }
  }
  const imageRef = `${cfg.image}:${req.targetVersion}`
  const compose = (...rest: string[]) => composeArgs(cfg, ...rest)
  const meta: Record<string, unknown> = {
    from: req.fromVersion,
    to: req.targetVersion,
  }
  let backupFile: string | null = null
  let failedStep: UpdateStep | null = null
  /** gateway profiles to update with the app: enabled in .env AND defined by the compose file (decided in preflight) */
  let gatewayProfiles: GatewayProfile[] = []
  let gatewayServices: string[] = []

  const finish = async (
    status: FinalStatus,
    step: UpdateStep | null,
    message: string,
    extra: Record<string, unknown> = {}
  ) => {
    note(`Kết thúc: ${status}`)
    const saved = await d.store.finish(req, {
      status,
      step,
      message: shortMessage(message, redact),
      log: log.tail(),
      metadata: {
        ...meta,
        durationMs: d.now() - t0,
        ...(failedStep ? { failedStep } : {}),
        ...(backupFile ? { backupFile } : {}),
        ...extra,
      },
    })
    if (!saved)
      console.error(
        "[updater] không ghi được trạng thái cuối: dòng yêu cầu không còn ở trạng thái running"
      )
    return status
  }

  // ---- preflight + steps that do not touch the running version ------------------------------------
  let prevVersion: string | null = null
  try {
    if (envReadError)
      throw new StepError(
        null,
        "Không đọc được file .env trong thư mục dự án (kiểm tra HOST_PROJECT_DIR và quyền mount)."
      )
    prevVersion = readEnvVar(envContent, "APP_VERSION")
    const check = checkTargetVersion(req.targetVersion, [
      req.fromVersion,
      prevVersion,
    ])
    if (!check.ok) throw new StepError(null, check.reason)
    if (!prevVersion)
      throw new StepError(
        null,
        "File .env chưa có APP_VERSION nên không thể quay về bản cũ nếu cập nhật lỗi. Thêm APP_VERSION=<phiên bản đang chạy> vào .env rồi bấm Cập nhật lại."
      )
    decideGateways()
    note(
      `Cập nhật ${req.fromVersion} -> ${req.targetVersion} (image ${imageRef})`
    )
    await stepDrain()
    await stepBackup()
    await stepPull()
    await stepMigrate()
  } catch (e) {
    const err = asStepError(e)
    failedStep = err.step
    note(
      `Lỗi${err.step ? ` ở bước ${STEP_LABEL[err.step]}` : ""}: ${err.reason}`
    )
    const where = err.step ? ` ở bước "${STEP_LABEL[err.step]}"` : ""
    return finish(
      "failed",
      err.step,
      `Cập nhật chưa được áp dụng${where}: ${err.reason}. Phiên bản đang chạy không bị ảnh hưởng.`
    )
  }

  // ---- swap ------------------------------------------------------------------------------------
  let replaced = false
  try {
    await stepRestart()
    await stepHealth(req.targetVersion, "healthcheck")
    return finish(
      "succeeded",
      "healthcheck",
      `Đã cập nhật lên v${req.targetVersion} thành công.`
    )
  } catch (e) {
    const err = asStepError(e)
    failedStep = err.step
    note(
      `Lỗi${err.step ? ` ở bước ${STEP_LABEL[err.step]}` : ""}: ${err.reason}`
    )
    const where = err.step ? ` ở bước "${STEP_LABEL[err.step]}"` : ""
    if (!replaced)
      return finish(
        "failed",
        err.step,
        `Cập nhật chưa được áp dụng${where}: ${err.reason}. Phiên bản đang chạy không bị ảnh hưởng.`
      )
    try {
      await stepRollback()
      return finish(
        "rolled_back",
        "rollback",
        `Bản mới v${req.targetVersion} lỗi${where}: ${err.reason}. Đã quay về phiên bản trước (v${prevVersion}).`,
        { rollback: "ok" }
      )
    } catch (re) {
      const rerr = asStepError(re)
      note(`Quay về bản cũ lỗi: ${rerr.reason}`)
      return finish(
        "failed",
        "rollback",
        `Bản mới lỗi${where} và việc quay về bản cũ cũng thất bại (${rerr.reason}). Cần xử lý trên máy chủ${backupFile ? `; bản sao lưu: backups/${backupFile}` : ""}: xem docs/sao-luu.md (sudo gen-image restore).`,
        { rollback: "failed" }
      )
    }
  }

  // ---- steps -----------------------------------------------------------------------------------
  function decideGateways() {
    const enabled = enabledGateways(envContent)
    if (!enabled.length) return
    let yaml: string | null = null
    if (d.files.readCompose) {
      try {
        yaml = d.files.readCompose()
      } catch {
        throw new StepError(
          null,
          "không đọc được docker-compose.yml của thư mục cài đặt"
        )
      }
    }
    const on: GatewayProfile[] = []
    for (const p of enabled) {
      const svc = gatewayServicesOf([p])[0]!
      if (yaml === null || composeDefinesService(yaml, svc)) on.push(p)
      else
        note(
          `COMPOSE_PROFILES bật ${p} nhưng docker-compose.yml chưa có dịch vụ ${svc}: bỏ qua dịch vụ này`
        )
    }
    gatewayProfiles = on
    gatewayServices = gatewayServicesOf(on)
    if (gatewayServices.length) meta.gateways = gatewayServices
  }

  /** the tag must really contain this version (baked in at build time) */
  async function assertBakedVersion(repo: string, what: string) {
    const ref = `${repo}:${req.targetVersion}`
    const insp = await run(
      `image inspect ${ref}`,
      [
        "image",
        "inspect",
        "--format",
        "{{range .Config.Env}}{{println .}}{{end}}",
        ref,
      ],
      60_000,
      { capture: true, quiet: true }
    )
    const baked = (insp.stdout ?? "")
      .split(/\r?\n/)
      .find((l) => l.startsWith(`${APP_VERSION_ENV}=`))
    if (!ok(insp) || baked !== `${APP_VERSION_ENV}=${req.targetVersion}`)
      throw new StepError(
        "pull",
        `image ${ref} không mang đúng phiên bản (${baked ?? `thiếu ${APP_VERSION_ENV}`})`
      )
    note(`Đã kiểm ${what}: đúng phiên bản v${req.targetVersion}`)
  }

  /** Ask the worker to stop starting new image generations and wait (at most drainMs) for running ones. Never fails. */
  async function stepDrain() {
    await setStep(
      "drain",
      "Đang tạm dừng tạo ảnh mới và chờ các ảnh đang tạo xong"
    )
    try {
      await d.store.setDrain(req.id, new Date(d.now()))
    } catch {
      note("Không ghi được cờ tạm dừng vào cơ sở dữ liệu - vẫn tiếp tục")
      return
    }
    const deadline = d.now() + cfg.timeouts.drainMs
    for (;;) {
      const snap = await d.store.readDrain().catch(() => null)
      const verdict = snap ? evaluateDrain(snap, req.id) : "waiting"
      if (verdict === "drained") {
        note("Worker đã tạm dừng nhận ảnh mới")
        return
      }
      if (verdict === "idle") {
        note("Không còn ảnh nào đang tạo")
        return
      }
      if (d.now() >= deadline) {
        note(
          `Hết ${Math.round(cfg.timeouts.drainMs / 60_000)} phút chờ - vẫn tiếp tục; ảnh đang tạo dở sẽ được chạy lại sau khi cập nhật`
        )
        return
      }
      await d.sleep(cfg.timeouts.pollMs)
    }
  }

  async function stepBackup() {
    await setStep("backup", "Đang sao lưu cơ sở dữ liệu trước khi cập nhật")
    const dir = path.join(cfg.projectDir, "backups")
    const name = backupFileName(new Date(d.now()))
    const partial = path.join(dir, `${name}.partial`)
    const final = path.join(dir, name)
    try {
      d.files.mkdirp(dir)
    } catch {
      throw new StepError("backup", "không tạo được thư mục backups")
    }
    const discard = (f: string) => {
      try {
        d.files.remove(f)
      } catch {
        /* nothing to remove */
      }
    }
    const dump = await run(
      "compose exec -T db pg_dump -Fc",
      compose(
        "exec",
        "-T",
        cfg.dbService,
        "pg_dump",
        "-U",
        cfg.pgUser,
        "-d",
        cfg.pgDb,
        "-Fc"
      ),
      cfg.timeouts.backupMs,
      { stdoutFile: partial }
    )
    if (!ok(dump)) {
      discard(partial)
      throw new StepError("backup", `pg_dump thất bại (${describe(dump)})`)
    }
    let size = 0
    try {
      size = d.files.size(partial)
    } catch {
      /* treated as empty */
    }
    if (size < 512) {
      discard(partial)
      throw new StepError("backup", "file sao lưu rỗng hoặc quá nhỏ")
    }
    // the dump must be readable by pg_restore before anything is touched
    const list = await run(
      "compose exec -T db pg_restore --list",
      compose("exec", "-T", cfg.dbService, "pg_restore", "--list"),
      120_000,
      { stdinFile: partial, capture: true, quiet: true }
    )
    if (!ok(list) || !(list.stdout ?? "").includes(";")) {
      discard(partial)
      throw new StepError(
        "backup",
        "file sao lưu không đọc lại được bằng pg_restore"
      )
    }
    try {
      d.files.rename(partial, final)
    } catch {
      discard(partial)
      throw new StepError("backup", "không đổi tên được file sao lưu")
    }
    backupFile = name
    note(`Đã sao lưu: backups/${name} (${formatBytes(size)})`)
  }

  async function pullAndVerify(
    repo: string,
    what: string,
    checkBaked: boolean
  ) {
    const ref = `${repo}:${req.targetVersion}`
    const pull = await run(`pull ${ref}`, ["pull", ref], cfg.timeouts.pullMs)
    if (!ok(pull)) {
      const why = explainDockerFailure(pull.tail)
      throw new StepError(
        "pull",
        why
          ? `không tải được image ${ref} - ${why}`
          : `không tải được image ${ref} (${describe(pull)})`
      )
    }
    if (checkBaked) await assertBakedVersion(repo, what)
    const mode = signatureMode(cfg.image, envContent)
    if (mode !== "verify") {
      note(SKIP_NOTE[mode])
      return
    }
    const signerRepo = readEnvVar(envContent, "UPDATE_REPO")!
    const why = await verifyImageSignature(
      (cmd, label, args, timeoutMs, extra) =>
        run(label, args, timeoutMs, { ...extra, cmd }),
      repo,
      req.targetVersion,
      signerRepo
    )
    if (why === COSIGN_MISSING)
      throw new StepError(
        "pull",
        `updater đang chạy không có công cụ cosign nên chưa xác minh được chữ ký số của ${ref}. Cài lại updater chính thức (docker compose pull updater && docker compose up -d updater) rồi bấm Cập nhật lại`
      )
    if (why !== null) {
      note(`Xác minh chữ ký số thất bại: ${why}`)
      throw new StepError("pull", signatureFailure(ref, req.targetVersion))
    }
    note(
      `Đã xác minh chữ ký số của ${what} (đúng workflow phát hành, đúng tag)`
    )
  }

  async function stepPull() {
    await setStep("pull", `Đang tải bản v${req.targetVersion}`)
    await pullAndVerify(cfg.image, "image ứng dụng", true)
    for (const p of gatewayProfiles)
      await pullAndVerify(gatewayImageOf(cfg.image, p), `image ${p}`, false)
  }

  async function stepMigrate() {
    await setStep(
      "migrate",
      "Đang cập nhật cơ sở dữ liệu bằng bản mới (bản đang chạy chưa bị thay)"
    )
    // APP_VERSION from the process env overrides .env for THIS command only: .env is not written yet.
    // --no-deps: db is already running; never let `run` start other services with the NEW tag before the swap
    const mig = await run(
      "compose run --rm --no-deps -T migrate",
      compose("run", "--rm", "--no-deps", "-T", "migrate"),
      cfg.timeouts.migrateMs,
      { env: { APP_VERSION: req.targetVersion } }
    )
    if (!ok(mig))
      throw new StepError("migrate", `migration thất bại (${describe(mig)})`)
    note("Cập nhật cơ sở dữ liệu xong")
  }

  async function writeAppVersion(
    version: string,
    keepBackup: boolean,
    step: UpdateStep
  ) {
    try {
      d.files.writeEnv(
        setEnvVar(d.files.readEnv(), "APP_VERSION", version),
        keepBackup
      )
    } catch {
      throw new StepError(step, "không ghi được APP_VERSION vào .env")
    }
  }

  async function stepRestart() {
    const services = restartServices(gatewayServices)
    await setStep(
      "restart",
      `Đang chuyển ${services.join(", ")} sang v${req.targetVersion}`
    )
    await writeAppVersion(req.targetVersion, true, "restart")
    replaced = true
    note(`Đã ghi APP_VERSION=${req.targetVersion} vào .env (bản gốc: .env.bak)`)
    // explicit services only: never an implicit "all services" of the compose file on the server
    const up = await run(
      `compose up -d --no-deps ${services.join(" ")}`,
      compose("up", "-d", "--no-deps", ...services),
      cfg.timeouts.restartMs
    )
    if (!ok(up))
      throw new StepError(
        "restart",
        `docker compose up thất bại (${describe(up)})`
      )
  }

  async function stepHealth(
    expectedTag: string | null,
    step: "healthcheck" | "rollback"
  ) {
    await setStep(
      step,
      step === "rollback"
        ? "Đang kiểm tra bản cũ sau khi quay về"
        : "Đang kiểm tra ứng dụng sau khi cập nhật"
    )
    const services = restartServices(gatewayServices)
    const deadline = d.now() + cfg.timeouts.healthMs
    let readySince: number | null = null
    let last = "chưa có kết quả"
    let restartingSeen = 0
    for (;;) {
      const ps = await run(
        `compose ps --all --format json ${services.join(" ")}`,
        compose("ps", "--all", "--format", "json", ...services),
        60_000,
        { capture: true, quiet: true }
      )
      if (ok(ps)) {
        const verdict = evaluateHealth(
          parseComposePs(ps.stdout ?? ""),
          services,
          expectedTag
        )
        if (verdict.state === "failed")
          throw new StepError(step, verdict.detail)
        if (verdict.state === "ready") {
          readySince ??= d.now()
          if (d.now() - readySince >= cfg.timeouts.stableMs) {
            note(`${services.join(", ")} chạy ổn định`)
            return
          }
        } else {
          readySince = null
          last = verdict.detail
          restartingSeen = verdict.restarting ? restartingSeen + 1 : 0
          if (restartingSeen >= 3) throw new StepError(step, verdict.detail)
        }
      } else {
        readySince = null
        last = `docker compose ps lỗi (${describe(ps)})`
      }
      if (d.now() >= deadline)
        throw new StepError(step, `quá thời gian chờ, ${last}`)
      await d.sleep(cfg.timeouts.pollMs)
    }
  }

  async function stepRollback() {
    await setStep("rollback", `Đang quay về phiên bản trước (v${prevVersion})`)
    await writeAppVersion(prevVersion!, false, "rollback") // keep .env.bak = the original
    const back = restartServices(gatewayServices)
    const up = await run(
      `compose up -d --no-deps ${back.join(" ")}`,
      compose("up", "-d", "--no-deps", ...back),
      cfg.timeouts.restartMs
    )
    if (!ok(up))
      throw new StepError(
        "rollback",
        `docker compose up thất bại (${describe(up)})`
      )
    await stepHealth(prevVersion, "rollback")
  }
}

function asStepError(e: unknown): StepError {
  if (e instanceof StepError) return e
  return new StepError(null, "lỗi không mong đợi trong updater")
}

// ---------------------------------------------------------------------------------------------
// After a successful update: disk hygiene, then replace the updater itself (best effort)
// ---------------------------------------------------------------------------------------------
/**
 * backups/: keep the KEEP_UPDATE_BACKUPS newest pre-update dumps (+ drop `.partial` leftovers). Images: remove version
 * tags of OUR repositories (app, -updater, -gateway-*) other than the target, the previous version (rollback target)
 * and the updater's own version. `docker image rm` without -f: an image still used by a container is kept.
 */
export async function pruneAfterUpdate(
  deps: Pick<RunDeps, "cfg" | "exec" | "files">,
  versions: { target: string; previous: string | null },
  say: (line: string) => void
): Promise<void> {
  const { cfg, exec } = deps
  const dir = path.join(cfg.projectDir, "backups")
  let names: string[] = []
  try {
    names = deps.files.list?.(dir) ?? []
  } catch {
    say("Không đọc được thư mục backups - bỏ qua dọn bản sao lưu cũ")
  }
  let removed = 0
  for (const n of selectOldUpdateBackups(names)) {
    try {
      deps.files.remove(path.join(dir, n))
      removed++
    } catch {
      say(`Không xoá được backups/${n} - bỏ qua`)
    }
  }
  if (removed)
    say(
      `Đã xoá ${removed} file sao lưu trước cập nhật cũ (giữ ${KEEP_UPDATE_BACKUPS} lần gần nhất)`
    )

  const base = { env: cfg.baseEnv, cwd: cfg.projectDir, timeoutMs: 120_000 }
  const keep = [versions.target, versions.previous ?? "", cfg.ownVersion]
  for (const repo of [
    cfg.image,
    updaterImageOf(cfg.image),
    gatewayImageOf(cfg.image, "chatgpt-gateway"),
    gatewayImageOf(cfg.image, "gemini-gateway"),
  ]) {
    const ls = await exec(
      "docker",
      ["image", "ls", repo, "--format", "{{.Tag}}"],
      {
        ...base,
        capture: true,
      }
    )
    if (!ok(ls)) continue
    for (const tag of selectOldImageTags(
      (ls.stdout ?? "").split(/\r?\n/),
      keep
    )) {
      const rm = await exec("docker", ["image", "rm", `${repo}:${tag}`], base)
      say(
        ok(rm)
          ? `Đã xoá image cũ ${repo}:${tag}`
          : `Giữ image ${repo}:${tag} (${describe(rm)})`
      )
    }
  }
}

export const SELF_UPDATE_HELPER = "gen-image-updater-selfupdate"

/**
 * The running updater cannot `docker compose up --force-recreate updater` itself (the CLI dies with the container
 * halfway). A throw-away helper container started from the NEW (verified) updater image does it instead. Called only
 * after the final status was written. Any failure leaves the old updater running.
 */
export async function recreateUpdater(
  deps: Pick<RunDeps, "cfg" | "exec" | "files">,
  targetVersion: string,
  say: (line: string) => void
): Promise<"skipped" | "started" | "failed"> {
  const { cfg, exec } = deps
  if (cfg.ownVersion === targetVersion) return "skipped"
  const env = cfg.baseEnv
  const base = {
    env,
    cwd: cfg.projectDir,
    timeoutMs: 15 * 60_000,
    onLine: (l: string) => say(l),
  }
  say(`Tự cập nhật updater lên v${targetVersion}`)
  let envContent = ""
  try {
    envContent = deps.files.readEnv()
  } catch {
    /* verify by default */
  }
  const updaterRepo = updaterImageOf(cfg.image)
  const pull = await exec("docker", composeArgs(cfg, "pull", "updater"), base)
  if (!ok(pull)) {
    say(
      `Không tải được image updater mới (${describe(pull)}); giữ updater hiện tại`
    )
    return "failed"
  }
  const mode = signatureMode(cfg.image, envContent)
  if (mode === "verify") {
    const why = await verifyImageSignature(
      (cmd, label, args, timeoutMs, extra) => {
        say(`$ ${cmd} ${label}`)
        return exec(cmd, args, {
          env: { ...env, ...extra.env },
          cwd: cfg.projectDir,
          timeoutMs,
          capture: extra.capture,
        })
      },
      updaterRepo,
      targetVersion,
      readEnvVar(envContent, "UPDATE_REPO")!
    )
    if (why !== null) {
      say(
        `Không xác minh được chữ ký số của image updater mới (${why}); giữ updater hiện tại`
      )
      return "failed"
    }
  } else {
    say(SKIP_NOTE[mode])
  }
  await exec("docker", ["rm", "-f", SELF_UPDATE_HELPER], {
    ...base,
    timeoutMs: 60_000,
  })
  const dir = cfg.projectDir
  // prettier-ignore
  const started = await exec(
    "docker",
    [
      "run", "-d", "--rm", "--name", SELF_UPDATE_HELPER,
      "--entrypoint", "docker",
      "-v", "/var/run/docker.sock:/var/run/docker.sock",
      "-v", `${dir}:${dir}`,
      "-w", dir,
      "-e", `HOST_PROJECT_DIR=${dir}`,
      "-e", `PWD=${dir}`,
      "-e", `COMPOSE_PROJECT_NAME=${cfg.composeProject}`,
      `${updaterRepo}:${targetVersion}`,
      "compose", "--project-directory", dir, "up", "-d", "--no-deps", "--force-recreate", "updater",
    ],
    { ...base, timeoutMs: 120_000 }
  )
  if (!ok(started)) {
    say(
      `Không khởi động được container tự cập nhật (${describe(started)}); giữ updater hiện tại`
    )
    return "failed"
  }
  say(
    "Đã giao việc thay updater cho container tạm; updater này sẽ được thay trong ít giây"
  )
  return "started"
}
