// Updater state machine tests with a fake docker / filesystem / store (no I/O). Harness adapted from
// Ads-Agent-Simple scripts/updater-run.test.ts (v0.19.0).
import { describe, expect, it } from "vitest"

import { readEnvVar, type DrainSnapshot } from "./updater-core"
import type { Exec, ExecOptions, ExecResult } from "./updater-exec"
import {
  SELF_UPDATE_HELPER,
  pruneAfterUpdate,
  recreateUpdater,
  runUpdate,
  type RunDeps,
  type RunFiles,
  type UpdaterConfig,
} from "./updater-run"
import type { FinishInfo, UpdateRequest } from "./updater-store"

const IMAGE = "ghcr.io/acme/gen-image"
const SIGNER =
  "https://github.com/Acme/Gen-Image/.github/workflows/docker.yml@refs/tags/"
const DIR = "/opt/gen-image"
const ENV0 = [
  "APP_DOMAIN=anh.example.com",
  "POSTGRES_PASSWORD=pgS3cretPassw0rd",
  "BETTER_AUTH_SECRET=authSecretValue0123456789abcdefABCDEF",
  "UPDATE_REPO=Acme/Gen-Image",
  "APP_VERSION=0.1.0",
  "",
].join("\n")
const REQ: UpdateRequest = {
  id: "11111111-1111-1111-1111-111111111111",
  fromVersion: "0.1.0",
  targetVersion: "0.2.0",
  requestedBy: "u1",
}

interface Call {
  cmd: string
  args: string[]
  opts: ExecOptions
  env: string
}
type Handler = (
  args: string[],
  opts: ExecOptions,
  ctx: { env: string; calls: Call[] },
  cmd: string
) => Partial<ExecResult & { lines: string[] }> | undefined

const okRes = (extra: Partial<ExecResult> = {}): ExecResult => ({
  code: 0,
  timedOut: false,
  ...extra,
})
const DIGEST = `sha256:${"d".repeat(64)}`
const isUp = (a: string[]) => a.includes("up")
const isMigrate = (a: string[]) => a.includes("run") && a.includes("migrate")

function psJson(
  tag: string,
  services: string[],
  over: Record<string, object> = {}
) {
  return services
    .map((s) =>
      JSON.stringify({
        Service: s,
        State: "running",
        Health: s === "worker" ? "" : "healthy",
        Image: `${s.endsWith("gateway") ? `${IMAGE}-x` : IMAGE}:${tag}`,
        ...over[s],
      })
    )
    .join("\n")
}

function harness(
  opts: {
    env?: string
    handler?: Handler
    failEnvWrite?: boolean
    image?: string
    drain?: DrainSnapshot[]
    compose?: string
  } = {}
) {
  const ctx = { env: opts.env ?? ENV0, calls: [] as Call[] }
  let t = 1_790_000_000_000
  const writes: Array<{ content: string; keepBackup: boolean }> = []
  const progress: Array<{ step?: string | null; message?: string }> = []
  const finished: FinishInfo[] = []
  const fsSizes = new Map<string, number>()
  const drainQueue = [...(opts.drain ?? [{ drained: null, busyItems: 0 }])]
  const drains: string[] = []

  const exec: Exec = async (cmd, args, o) => {
    expect(["docker", "cosign"]).toContain(cmd)
    expect(args.every((a) => typeof a === "string")).toBe(true)
    ctx.calls.push({ cmd, args, opts: o, env: ctx.env })
    t += 500
    const custom = opts.handler?.(args, o, ctx, cmd)
    for (const l of custom?.lines ?? []) o.onLine?.(l, "stderr")
    if (
      custom &&
      (custom.code !== undefined ||
        custom.timedOut ||
        custom.error ||
        custom.stdout !== undefined)
    )
      return { ...okRes(), ...custom }
    if (args.includes("pg_dump")) {
      if (o.stdoutFile) fsSizes.set(o.stdoutFile, 4096)
      return okRes()
    }
    if (args.includes("pg_restore"))
      return okRes({ stdout: "; Archive created\n; TOC Entries: 12\n" })
    if (cmd === "cosign") return okRes({ stdout: "[]" })
    if (args[0] === "pull") return okRes()
    if (args[0] === "image" && args.includes("{{json .RepoDigests}}")) {
      const repo = args[args.length - 1]!.replace(/:[^:/]+$/, "")
      return okRes({ stdout: JSON.stringify([`${repo}@${DIGEST}`]) })
    }
    if (args[0] === "image" && args[1] === "inspect") {
      const tag = args[args.length - 1]!.split(":").pop()
      return okRes({ stdout: `PATH=/usr/bin\nAPP_BUILD_VERSION=${tag}\n` })
    }
    if (args.includes("ps")) {
      const tag = readEnvVar(ctx.env, "APP_VERSION") ?? "x"
      const services = args.slice(args.indexOf("json") + 1)
      return okRes({ stdout: custom?.stdout ?? psJson(tag, services) })
    }
    return okRes()
  }
  const files: RunFiles = {
    readEnv: () => ctx.env,
    writeEnv: (content, keepBackup) => {
      if (opts.failEnvWrite) throw new Error("EACCES")
      writes.push({ content, keepBackup })
      ctx.env = content
    },
    mkdirp: () => {},
    size: (f) => fsSizes.get(f) ?? 0,
    remove: (f) => void fsSizes.delete(f),
    rename: (a, b) => {
      fsSizes.set(b, fsSizes.get(a) ?? 0)
      fsSizes.delete(a)
    },
    ...(opts.compose !== undefined ? { readCompose: () => opts.compose! } : {}),
  }
  const cfg: UpdaterConfig = {
    projectDir: DIR,
    image: opts.image ?? IMAGE,
    composeProject: "gen-image",
    dbService: "db",
    pgUser: "genimage",
    pgDb: "genimage",
    baseEnv: { PATH: "/usr/bin", PWD: DIR },
    ownVersion: "0.1.0",
    timeouts: {
      drainMs: 60_000,
      backupMs: 1000,
      pullMs: 1000,
      migrateMs: 1000,
      restartMs: 1000,
      healthMs: 120_000,
      stableMs: 10_000,
      pollMs: 5_000,
    },
  }
  const deps: RunDeps = {
    cfg,
    exec,
    files,
    store: {
      progress: async (_id, p) => void progress.push(p),
      finish: async (_r, info) => (finished.push(info), true),
      setDrain: async (id) => void drains.push(id),
      readDrain: async () =>
        drainQueue.length > 1 ? drainQueue.shift()! : drainQueue[0]!,
    },
    sleep: async (ms) => void (t += ms),
    now: () => t,
  }
  return { deps, ctx, writes, progress, finished, drains }
}

const stepsOf = (p: Array<{ step?: string | null }>) =>
  [...new Set(p.map((x) => x.step).filter(Boolean))] as string[]

describe("runUpdate - happy path", () => {
  it("runs drain -> backup -> pull -> migrate -> restart -> healthcheck and succeeds", async () => {
    const h = harness()
    const status = await runUpdate(REQ, h.deps)
    expect(status).toBe("succeeded")
    expect(stepsOf(h.progress)).toEqual([
      "drain",
      "backup",
      "pull",
      "migrate",
      "restart",
      "healthcheck",
    ])
    expect(h.drains).toEqual([REQ.id])
    expect(readEnvVar(h.ctx.env, "APP_VERSION")).toBe("0.2.0")
    expect(h.writes[0]!.keepBackup).toBe(true)
    expect(h.finished[0]!.metadata.backupFile).toMatch(
      /^pre-update-\d{8}-\d{6}\.dump$/
    )
  })

  it("migrates with APP_VERSION=target BEFORE .env is written, with --no-deps", async () => {
    const h = harness()
    await runUpdate(REQ, h.deps)
    const mig = h.ctx.calls.find((c) => isMigrate(c.args))!
    expect(mig.opts.env.APP_VERSION).toBe("0.2.0")
    expect(mig.args).toContain("--no-deps")
    expect(readEnvVar(mig.env, "APP_VERSION")).toBe("0.1.0")
  })

  it("verifies the cosign signature with the exact workflow identity of UPDATE_REPO (original casing)", async () => {
    const h = harness()
    await runUpdate(REQ, h.deps)
    const cosign = h.ctx.calls.find((c) => c.cmd === "cosign")!
    expect(cosign.args).toContain(`${SIGNER}v0.2.0`)
    expect(cosign.args[cosign.args.length - 1]).toBe(`${IMAGE}@${DIGEST}`)
  })

  it("restarts only explicit services and includes the enabled gateways", async () => {
    const h = harness({
      env: `${ENV0}COMPOSE_PROFILES=updater,gemini-gateway\n`,
      compose:
        "services:\n  web:\n  worker:\n  gemini-gateway:\n  chatgpt-gateway:\n",
    })
    expect(await runUpdate(REQ, h.deps)).toBe("succeeded")
    const up = h.ctx.calls.find((c) => isUp(c.args))!
    expect(up.args.slice(-5)).toEqual([
      "-d",
      "--no-deps",
      "web",
      "worker",
      "gemini-gateway",
    ])
    expect(
      h.ctx.calls.some(
        (c) =>
          c.args[0] === "pull" && c.args[1] === `${IMAGE}-gateway-gemini:0.2.0`
      )
    ).toBe(true)
    expect(
      h.ctx.calls.some((c) => c.args[1]?.includes("gateway-chatgpt"))
    ).toBe(false)
  })

  it("skips signature checks for a fork image (APP_IMAGE is not the GHCR image of UPDATE_REPO)", async () => {
    const h = harness({ image: "ghcr.io/someone/fork" })
    expect(await runUpdate(REQ, h.deps)).toBe("succeeded")
    expect(h.ctx.calls.some((c) => c.cmd === "cosign")).toBe(false)
  })

  it("never puts a secret of .env into the stored log", async () => {
    const h = harness({
      handler: (args) =>
        args.includes("migrate")
          ? { lines: ["connect pgS3cretPassw0rd failed"] }
          : undefined,
    })
    await runUpdate(REQ, h.deps)
    expect(h.finished[0]!.log).not.toContain("pgS3cretPassw0rd")
    expect(h.finished[0]!.log).toContain("[redacted]")
  })
})

describe("runUpdate - drain", () => {
  it("waits while generations run, then goes on", async () => {
    const h = harness({
      drain: [
        { drained: null, busyItems: 2 },
        { drained: null, busyItems: 1 },
        { drained: null, busyItems: 0 },
      ],
    })
    expect(await runUpdate(REQ, h.deps)).toBe("succeeded")
    expect(h.finished[0]!.log).toContain("Không còn ảnh nào đang tạo")
  })

  it("never fails the update when the worker never drains (timeout)", async () => {
    const h = harness({ drain: [{ drained: null, busyItems: 3 }] })
    expect(await runUpdate(REQ, h.deps)).toBe("succeeded")
    expect(h.finished[0]!.log).toContain("vẫn tiếp tục")
  })

  it("accepts the worker acknowledgement of THIS request only", async () => {
    const h = harness({
      drain: [
        { drained: { requestId: "other" }, busyItems: 1 },
        { drained: { requestId: REQ.id }, busyItems: 1 },
      ],
    })
    expect(await runUpdate(REQ, h.deps)).toBe("succeeded")
    expect(h.finished[0]!.log).toContain("Worker đã tạm dừng")
  })
})

describe("runUpdate - failures before the swap", () => {
  it("refuses a target that is not newer", async () => {
    const h = harness()
    expect(await runUpdate({ ...REQ, targetVersion: "0.1.0" }, h.deps)).toBe(
      "failed"
    )
    expect(h.ctx.calls).toHaveLength(0)
    expect(h.finished[0]!.message).toContain("không bị ảnh hưởng")
  })

  it("refuses when .env has no APP_VERSION (no rollback target)", async () => {
    const h = harness({ env: ENV0.replace("APP_VERSION=0.1.0\n", "") })
    expect(await runUpdate(REQ, h.deps)).toBe("failed")
    expect(h.ctx.calls).toHaveLength(0)
  })

  it("fails at backup when pg_dump fails and touches nothing else", async () => {
    const h = harness({
      handler: (a) =>
        a.includes("pg_dump") ? { code: 1, lines: ["boom"] } : undefined,
    })
    expect(await runUpdate(REQ, h.deps)).toBe("failed")
    expect(h.finished[0]!.step).toBe("backup")
    expect(h.ctx.calls.some((c) => c.args[0] === "pull")).toBe(false)
    expect(h.writes).toHaveLength(0)
  })

  it("explains a GHCR permission error on pull", async () => {
    const h = harness({
      handler: (a) =>
        a[0] === "pull"
          ? { code: 1, lines: ["Error response: denied: denied"] }
          : undefined,
    })
    expect(await runUpdate(REQ, h.deps)).toBe("failed")
    expect(h.finished[0]!.step).toBe("pull")
    expect(h.finished[0]!.message).toContain("read:packages")
  })

  it("fails when the image does not carry the target version", async () => {
    const h = harness({
      handler: (a) =>
        a[0] === "image" &&
        a.includes("{{range .Config.Env}}{{println .}}{{end}}")
          ? { stdout: "APP_BUILD_VERSION=0.1.9\n" }
          : undefined,
    })
    expect(await runUpdate(REQ, h.deps)).toBe("failed")
    expect(h.finished[0]!.message).toContain("không mang đúng phiên bản")
  })

  it("fails closed when the signature does not verify", async () => {
    const h = harness({
      handler: (_a, _o, _c, cmd) =>
        cmd === "cosign" ? { code: 1 } : undefined,
    })
    expect(await runUpdate(REQ, h.deps)).toBe("failed")
    expect(h.finished[0]!.message).toContain("chữ ký số")
    expect(h.writes).toHaveLength(0)
  })

  it("fails at migrate without writing .env", async () => {
    const h = harness({
      handler: (a) => (isMigrate(a) ? { code: 1 } : undefined),
    })
    expect(await runUpdate(REQ, h.deps)).toBe("failed")
    expect(h.finished[0]!.step).toBe("migrate")
    expect(readEnvVar(h.ctx.env, "APP_VERSION")).toBe("0.1.0")
  })
})

describe("runUpdate - rollback", () => {
  it("rolls back to the previous version when the new web is unhealthy", async () => {
    const h = harness({
      handler: (a, _o, ctx) =>
        a.includes("ps") && readEnvVar(ctx.env, "APP_VERSION") === "0.2.0"
          ? {
              stdout: psJson("0.2.0", ["web", "worker"], {
                web: { Health: "unhealthy" },
              }),
            }
          : undefined,
    })
    expect(await runUpdate(REQ, h.deps)).toBe("rolled_back")
    expect(readEnvVar(h.ctx.env, "APP_VERSION")).toBe("0.1.0")
    expect(h.writes.at(-1)!.keepBackup).toBe(false)
    expect(h.finished[0]!.message).toContain(
      "Đã quay về phiên bản trước (v0.1.0)"
    )
    expect(h.ctx.calls.filter((c) => isUp(c.args))).toHaveLength(2)
  })

  it("reports failed + backup file when the rollback also fails", async () => {
    const h = harness({
      handler: (a, _o, ctx) => {
        if (isUp(a) && readEnvVar(ctx.env, "APP_VERSION") === "0.1.0")
          return { code: 1 }
        if (a.includes("ps") && readEnvVar(ctx.env, "APP_VERSION") === "0.2.0")
          return {
            stdout: psJson("0.2.0", ["web", "worker"], {
              worker: { State: "exited" },
            }),
          }
        return undefined
      },
    })
    expect(await runUpdate(REQ, h.deps)).toBe("failed")
    expect(h.finished[0]!.step).toBe("rollback")
    expect(h.finished[0]!.message).toMatch(/backups\/pre-update-/)
  })

  it("gives up on a restart loop before the deadline", async () => {
    const h = harness({
      handler: (a, _o, ctx) =>
        a.includes("ps") && readEnvVar(ctx.env, "APP_VERSION") === "0.2.0"
          ? {
              stdout: psJson("0.2.0", ["web", "worker"], {
                worker: { State: "restarting" },
              }),
            }
          : undefined,
    })
    expect(await runUpdate(REQ, h.deps)).toBe("rolled_back")
  })
})

describe("after the update", () => {
  it("prunes old pre-update dumps and old image tags but keeps target, previous and own version", async () => {
    const h = harness({
      handler: (a) =>
        a[0] === "image" && a[1] === "ls"
          ? { stdout: "0.0.9\n0.1.0\n0.2.0\nmain\n" }
          : undefined,
    })
    const removed: string[] = []
    h.deps.files.list = () => [
      "pre-update-20260101-000000.dump",
      "pre-update-20260201-000000.dump",
      "pre-update-20260301-000000.dump",
      "pre-update-20260401-000000.dump",
      "genimage_2026-04-01_000000.dump",
    ]
    h.deps.files.remove = (f) => void removed.push(f)
    await pruneAfterUpdate(
      h.deps,
      { target: "0.2.0", previous: "0.1.0" },
      () => {}
    )
    expect(removed).toEqual([`${DIR}/backups/pre-update-20260101-000000.dump`])
    const rms = h.ctx.calls
      .filter((c) => c.args[1] === "rm")
      .map((c) => c.args[2])
    expect(rms).toContain(`${IMAGE}:0.0.9`)
    expect(
      rms.some(
        (r) =>
          r?.endsWith(":0.1.0") || r?.endsWith(":0.2.0") || r?.endsWith(":main")
      )
    ).toBe(false)
  })

  it("recreates the updater through a helper container from the new verified image", async () => {
    const h = harness()
    expect(await recreateUpdater(h.deps, "0.2.0", () => {})).toBe("started")
    const run = h.ctx.calls.find((c) => c.args[0] === "run")!
    expect(run.args).toContain(SELF_UPDATE_HELPER)
    expect(run.args).toContain(`${IMAGE}-updater:0.2.0`)
    expect(h.ctx.calls.some((c) => c.cmd === "cosign")).toBe(true)
  })

  it("skips recreating when the updater already runs the target", async () => {
    const h = harness()
    expect(await recreateUpdater(h.deps, "0.1.0", () => {})).toBe("skipped")
  })
})
