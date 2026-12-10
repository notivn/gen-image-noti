// DEV/TEST ONLY - the end-to-end environment of Playwright (tests/e2e). Never deployed.
// Adapted from Ads-Agent-Simple scripts/e2e-env.mjs (v0.19.0) without the ad-platform / LLM / Telegram / Zalo mocks.
//
//   node scripts/e2e-env.mjs          # started by playwright.config.ts as its webServer; also runnable by hand
//
// On a DEDICATED database (default postgres://genimage:genimage_dev@127.0.0.1:5434/gen_image_e2e; dropped,
// re-created and migrated on every start - the dev database `genimage` is never touched) it starts:
//   - the pg-boss worker (tsx scripts/worker.ts) with GATEWAY_FAKE=1 (no real ChatGPT / Gemini call),
//   - the web app: `next start` of the existing production build (.next, run `pnpm build` first) on E2E_PORT.
// Logs: tmp/e2e/logs/{worker,web}.log. Ctrl+C (or Playwright at the end) stops everything.
//
// Env: E2E_PORT (3290), E2E_DATABASE_URL (or DEV_DB_PORT to pick the dev Postgres port), E2E_SETUP_TOKEN.
import { spawn, spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs"
import { createRequire } from "node:module"
import net from "node:net"
import path from "node:path"
import { fileURLToPath } from "node:url"
import pg from "pg"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const OUT = path.join(root, "tmp", "e2e")
const LOGS = path.join(OUT, "logs")

const num = (v, d) => (v && Number.isFinite(Number(v)) ? Number(v) : d)
const PORT = num(process.env.E2E_PORT, 3290)
const HOST = "127.0.0.1"
const BASE_URL = `http://${HOST}:${PORT}`
const DATABASE_URL =
  process.env.E2E_DATABASE_URL ||
  `postgres://genimage:genimage_dev@127.0.0.1:${num(process.env.DEV_DB_PORT, 5434)}/gen_image_e2e`

const secret = (bytes = 32) => randomBytes(bytes).toString("base64url")
const SETUP_TOKEN = process.env.E2E_SETUP_TOKEN || secret(24)

const log = (msg) => console.log(`[e2e-env] ${msg}`)

function assertPortFree(port) {
  return new Promise((resolve, reject) => {
    const s = net.createServer()
    s.once("error", () =>
      reject(
        new Error(
          `cổng ${port} đang bận - tắt tiến trình đang dùng cổng này rồi chạy lại`
        )
      )
    )
    s.listen(port, HOST, () => s.close(() => resolve()))
  })
}

async function prepareDatabase() {
  const target = new URL(DATABASE_URL)
  const dbName = decodeURIComponent(target.pathname.slice(1))
  if (!/^[A-Za-z0-9_]+_e2e$/.test(dbName))
    throw new Error(
      `database e2e phải có tên dạng <tên>_e2e (đang là "${dbName}") - không bao giờ dùng database dev`
    )
  const admin = new URL(DATABASE_URL)
  admin.pathname = "/postgres"
  const client = new pg.Client({ connectionString: admin.toString() })
  await client.connect()
  try {
    await client.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`)
    await client.query(`CREATE DATABASE "${dbName}"`)
  } finally {
    await client.end()
  }
  const r = spawnSync(
    process.execPath,
    [require.resolve("tsx/cli"), "scripts/migrate.ts"],
    { cwd: root, env: { ...baseEnv(), DATABASE_URL }, encoding: "utf8" }
  )
  if (r.status !== 0)
    throw new Error(`migrate thất bại:\n${r.stdout}\n${r.stderr}`)
  log(`database ${dbName} re-created + migrated`)
}

/** process.env without the app variables of a developer .env (the dev DATABASE_URL etc. must never leak in). */
function baseEnv() {
  const env = { ...process.env }
  for (const k of Object.keys(env))
    if (
      /^(DATABASE_URL|TEST_DATABASE_URL|ENCRYPTION_KEYS|BETTER_AUTH_|SETUP_TOKEN|UPDATE_|APP_|NODE_ENV|POSTGRES_|DEV_DB_PORT|DB_POOL_MAX|E2E_|CHATGPT_GATEWAY_|GEMINI_|GATEWAY_FAKE|MEDIA_DIR|COMPOSE_PROFILES)/.test(
        k
      )
    )
      delete env[k]
  return env
}

const children = new Set()
let stopping = false

function startChild(name, args, env, readyRe) {
  const out = createWriteStream(path.join(LOGS, `${name}.log`), { flags: "w" })
  const child = spawn(process.execPath, args, {
    cwd: root,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  })
  children.add(child)
  return new Promise((resolve, reject) => {
    let ready = !readyRe
    let buf = ""
    const onData = (chunk) => {
      out.write(chunk)
      if (ready) return
      buf += chunk.toString("utf8")
      if (readyRe.test(buf)) {
        ready = true
        buf = ""
        resolve(child)
      } else if (buf.length > 64_000) buf = buf.slice(-8000)
    }
    child.stdout.on("data", onData)
    child.stderr.on("data", onData)
    child.on("exit", (code, sig) => {
      children.delete(child)
      out.end()
      if (!ready)
        reject(
          new Error(
            `${name} dừng khi đang khởi động (code ${code ?? sig}) - xem tmp/e2e/logs/${name}.log`
          )
        )
      else if (!stopping) {
        log(
          `${name} đã dừng bất ngờ (code ${code ?? sig}) - xem tmp/e2e/logs/${name}.log`
        )
        void stop(1)
      }
    })
    if (ready) resolve(child)
  })
}

function killTree(child) {
  if (!child.pid || child.exitCode !== null) return
  if (process.platform === "win32")
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      windowsHide: true,
    })
  else child.kill("SIGTERM")
}

async function stop(code = 0) {
  if (stopping) return
  stopping = true
  for (const c of children) killTree(c)
  process.exit(code)
}

function newestMtime(dir) {
  let newest = 0
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    newest = Math.max(
      newest,
      e.isDirectory() ? newestMtime(p) : statSync(p).mtimeMs
    )
  }
  return newest
}

async function waitFor(url, timeoutMs) {
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    try {
      const r = await fetch(url)
      if (r.ok) return
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`${url} không phản hồi sau ${timeoutMs / 1000} s`)
}

async function main() {
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"])
    process.on(sig, () => void stop(0))
  mkdirSync(LOGS, { recursive: true })

  const buildId = path.join(root, ".next", "BUILD_ID")
  if (!existsSync(buildId))
    throw new Error(
      "chưa có bản build production (.next/BUILD_ID) - chạy `pnpm build` trước khi chạy e2e"
    )
  if (newestMtime(path.join(root, "src")) > statSync(buildId).mtimeMs)
    log(
      "CẢNH BÁO: src/ mới hơn bản build .next - e2e đang chạy trên bản build cũ (chạy `pnpm build` để cập nhật)"
    )

  await assertPortFree(PORT)
  await prepareDatabase()
  // state of the previous run belongs to the database just dropped
  rmSync(path.join(OUT, ".auth"), { recursive: true, force: true })
  const mediaDir = path.join(OUT, "media")
  rmSync(mediaDir, { recursive: true, force: true })
  mkdirSync(mediaDir, { recursive: true })

  const appEnv = {
    ...baseEnv(),
    NODE_ENV: "production",
    DATABASE_URL,
    APP_DOMAIN: "localhost",
    APP_TIMEZONE: "Asia/Ho_Chi_Minh",
    MEDIA_DIR: mediaDir,
    // throwaway key (share links store the token sealed with it, so the list can copy a link again)
    ENCRYPTION_KEYS: `e2e:${randomBytes(32).toString("base64")}`,
    GATEWAY_FAKE: "1",
    // the update check must never reach a real repo from tests
    UPDATE_REPO: "notivn/gen-image-e2e-no-such-repo",
    NEXT_TELEMETRY_DISABLED: "1",
  }

  await startChild(
    "worker",
    [require.resolve("tsx/cli"), "scripts/worker.ts"],
    { ...appEnv, APP_PROCESS_NAME: "gen-image-worker-e2e" },
    /\[worker\] ready/
  )
  log("worker ready")
  await startChild(
    "web",
    [
      require.resolve("next/dist/bin/next"),
      "start",
      "--port",
      String(PORT),
      "--hostname",
      HOST,
    ],
    {
      ...appEnv,
      PORT: String(PORT),
      BETTER_AUTH_URL: BASE_URL,
      BETTER_AUTH_SECRET: secret(),
      SETUP_TOKEN,
    },
    null
  )
  await waitFor(`${BASE_URL}/api/health`, 120_000)
  log(`ready - web ${BASE_URL} · logs tmp/e2e/logs/`)
}

main().catch((e) => {
  console.error(`[e2e-env] ${e instanceof Error ? e.message : String(e)}`)
  void stop(1)
})
