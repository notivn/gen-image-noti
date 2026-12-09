// Admin CLI (`pnpm cli <command>`; in production `sudo gen-image <command>`, which runs
// `docker compose exec web node dist/cli.mjs <command>`). Framework-free (no `next/*`). Commands:
//   unlock <email>           clear the sign-in lockout counters of an account (after too many wrong passwords)
//   reset-password <email>   new temporary password, sign out everywhere, force a change at the next sign-in
//   update-status            last update requests + updater heartbeat (what /settings/updates shows)
//   version                  print the version of this build
// reset-password adapted from Ads-Agent-Simple scripts/cli.ts (v0.19.0) without Telegram/Zalo.
import { hashPassword } from "better-auth/crypto"
import { and, desc, eq, like, sql } from "drizzle-orm"

import { generateTempPassword } from "@/lib/schemas/users"
import { UPDATER_ONLINE_WINDOW_MS } from "@/lib/update-types"
import { safeErrorForLog } from "@/server/audit/safe-error"
import { CLI_ACTOR, logActivity } from "@/server/audit/activity"
import { clearLoginFailures, normalizeEmail } from "@/server/auth/lockout"
import { closeDb, db } from "@/server/db"
import {
  account,
  session,
  systemUpdateRequests,
  user,
  verification,
} from "@/server/db/schema"
import { readUpdaterInternals, runningVersion } from "@/server/updates/check"

const HELP = `Gen Image CLI - cách dùng: gen-image <lệnh> (máy chủ) hoặc pnpm cli <lệnh> (máy dev)
  unlock <email>           Mở khoá đăng nhập cho tài khoản bị khoá vì nhập sai mật khẩu nhiều lần
  reset-password <email>   Đặt mật khẩu tạm mới, đăng xuất mọi thiết bị, buộc đổi mật khẩu ở lần đăng nhập tới
  update-status            Xem 5 lần cập nhật gần nhất và trạng thái bộ cập nhật
  version                  In phiên bản đang chạy`

class CliError extends Error {}

function newId(size = 32): string {
  const alphabet =
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
  const max = 256 - (256 % alphabet.length)
  const out: string[] = []
  while (out.length < size) {
    const buf = new Uint8Array(64)
    globalThis.crypto.getRandomValues(buf)
    for (const b of buf)
      if (b < max && out.length < size) out.push(alphabet[b % alphabet.length]!)
  }
  return out.join("")
}

function requireEmail(raw: string | undefined, cmd: string): string {
  const email = normalizeEmail(raw)
  if (!email)
    throw new CliError(`Thiếu email. Ví dụ: gen-image ${cmd} ten@congty.vn`)
  return email
}

async function resetPassword(email: string): Promise<void> {
  const [u] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(sql`lower(${user.email})`, email))
    .limit(1)
  if (!u) throw new CliError(`Không có tài khoản ${email}.`)
  const password = generateTempPassword()
  const hash = await hashPassword(password)
  await db.transaction(async (tx) => {
    const now = new Date()
    const updated = await tx
      .update(account)
      .set({ password: hash, updatedAt: now })
      .where(
        and(eq(account.userId, u.id), eq(account.providerId, "credential"))
      )
      .returning({ id: account.id })
    if (updated.length === 0) {
      await tx.insert(account).values({
        id: newId(),
        accountId: u.id,
        providerId: "credential",
        userId: u.id,
        password: hash,
        createdAt: now,
        updatedAt: now,
      })
    }
    await tx
      .update(user)
      .set({ mustChangePassword: true })
      .where(eq(user.id, u.id))
    await tx.delete(session).where(eq(session.userId, u.id))
    // "trust this device" cookies must not skip 2FA after a password reset
    await tx
      .delete(verification)
      .where(
        and(
          like(verification.identifier, "trust-device-%"),
          eq(verification.value, u.id)
        )
      )
    await logActivity(tx, {
      actor: CLI_ACTOR,
      action: "user.password.reset",
      target: { type: "user", id: u.id, label: email },
      metadata: {
        via: "cli",
        forcedChangeOnLogin: true,
        sessionsRevoked: true,
      },
    })
  })
  await clearLoginFailures(email)
  console.log(`Đã đặt mật khẩu tạm cho ${email}: ${password}`)
  console.log(
    "Gửi mật khẩu này cho người dùng qua kênh riêng. Họ phải đổi mật khẩu ngay khi đăng nhập."
  )
}

async function updateStatus(): Promise<void> {
  const internals = await readUpdaterInternals()
  const hb = internals.heartbeat
  const online =
    !!hb && Date.now() - Date.parse(hb.at) < UPDATER_ONLINE_WINDOW_MS
  console.log(`Phiên bản đang chạy: ${runningVersion()}`)
  console.log(
    `Bộ cập nhật: ${online ? "đang hoạt động" : "chưa kết nối"}${hb ? ` (liên lạc lần cuối ${hb.at}${hb.version ? `, bản ${hb.version}` : ""})` : ""}`
  )
  const rows = await db
    .select({
      createdAt: systemUpdateRequests.createdAt,
      from: systemUpdateRequests.fromVersion,
      to: systemUpdateRequests.targetVersion,
      status: systemUpdateRequests.status,
      step: systemUpdateRequests.step,
      message: systemUpdateRequests.message,
    })
    .from(systemUpdateRequests)
    .orderBy(desc(systemUpdateRequests.createdAt))
    .limit(5)
  if (rows.length === 0) {
    console.log("Chưa có lần cập nhật nào.")
    return
  }
  console.log("Các lần cập nhật gần nhất:")
  for (const r of rows) {
    const when = r.createdAt.toISOString().replace("T", " ").slice(0, 19)
    console.log(
      `  ${when} UTC  ${r.from} -> ${r.to}  ${r.status}${r.step ? ` (bước ${r.step})` : ""}${r.message ? `\n      ${r.message}` : ""}`
    )
  }
}

async function main(argv: string[]): Promise<number> {
  const [cmd, ...args] = argv
  switch (cmd) {
    case "unlock": {
      const email = requireEmail(args[0], "unlock")
      await clearLoginFailures(email)
      await logActivity(db, {
        actor: CLI_ACTOR,
        action: "user.update",
        target: { type: "user", label: email },
        metadata: { cli: "unlock" },
      })
      console.log(`Đã mở khoá đăng nhập cho ${email}.`)
      return 0
    }
    case "reset-password":
      await resetPassword(requireEmail(args[0], "reset-password"))
      return 0
    case "update-status":
      await updateStatus()
      return 0
    case "version":
      console.log(runningVersion())
      return 0
    default:
      console.log(HELP)
      return cmd && cmd !== "help" && cmd !== "--help" ? 2 : 0
  }
}

main(process.argv.slice(2))
  .then(async (code) => {
    await closeDb().catch(() => {})
    process.exit(code)
  })
  .catch(async (e) => {
    if (e instanceof CliError) console.error(e.message)
    else console.error(`[cli] ${safeErrorForLog(e)}`)
    await closeDb().catch(() => {})
    process.exit(e instanceof CliError ? 2 : 1)
  })
