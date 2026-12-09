// Admin CLI (`pnpm cli <command>`, in production `docker compose exec web node dist/cli.mjs <command>`).
// Framework-free (no `next/*`). Commands:
//   unlock <email>   clear the sign-in lockout counters of an account (after too many wrong passwords)
//   version          print the version of this build
import { safeErrorForLog } from "@/server/audit/safe-error"
import { CLI_ACTOR, logActivity } from "@/server/audit/activity"
import { clearLoginFailures, normalizeEmail } from "@/server/auth/lockout"
import { closeDb, db } from "@/server/db"
import { APP_VERSION } from "@/lib/version"

const HELP = `Cách dùng: pnpm cli <lệnh>
  unlock <email>   Mở khoá đăng nhập cho tài khoản bị khoá vì nhập sai mật khẩu nhiều lần
  version          In phiên bản đang chạy`

async function main(argv: string[]): Promise<number> {
  const [cmd, ...args] = argv
  switch (cmd) {
    case "unlock": {
      const email = normalizeEmail(args[0])
      if (!email) {
        console.error("Thiếu email. Ví dụ: pnpm cli unlock ten@congty.vn")
        return 2
      }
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
    case "version":
      console.log(APP_VERSION)
      return 0
    default:
      console.log(HELP)
      return cmd ? 2 : 0
  }
}

main(process.argv.slice(2))
  .then(async (code) => {
    await closeDb().catch(() => {})
    process.exit(code)
  })
  .catch(async (e) => {
    console.error(`[cli] ${safeErrorForLog(e)}`)
    await closeDb().catch(() => {})
    process.exit(1)
  })
