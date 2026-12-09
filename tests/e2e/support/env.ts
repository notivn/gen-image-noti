// Shared e2e context: the test admin and the storage-state path (tmp/e2e is git-ignored).
import path from "node:path"

export const ROOT = path.resolve(import.meta.dirname, "..", "..", "..")
export const E2E_DIR = path.join(ROOT, "tmp", "e2e")
export const ADMIN_STATE = path.join(E2E_DIR, ".auth", "admin.json")

export const ADMIN = {
  name: "Quản trị E2E",
  email: "admin@e2e.test",
  get password(): string {
    const p = process.env.E2E_ADMIN_PASSWORD
    if (!p)
      throw new Error(
        "E2E_ADMIN_PASSWORD chưa có (playwright.config.ts tạo biến này)"
      )
    return p
  },
}

export function setupToken(): string {
  const t = process.env.E2E_SETUP_TOKEN
  if (!t)
    throw new Error(
      "E2E_SETUP_TOKEN chưa có (playwright.config.ts tạo biến này)"
    )
  return t
}
