// Publish a release by tag (update-system.md "Phát hành"): run on the developer machine (Windows or Linux).
//
//   pnpm release 0.1.1             check, bump package.json, commit, tag v0.1.1, push main + the tag
//   pnpm release 0.1.1 --dry-run   only the checks, changes nothing
//
// Pushing the tag starts .github/workflows/docker.yml: signed images on ghcr.io/<repo>[-updater|-gateway-*], then the
// GitHub Release from release-notes/vX.Y.Z.md. Every installed server sees the new version on /settings/updates
// within 6 hours (or at once with "Kiểm tra ngay") and updates with one click.
// Checks before anything is changed: semver, on main, clean tree, not behind origin/main, tag unused (local + remote),
// release-notes/vX.Y.Z.md starts with "... phiên bản X.Y.Z", docs/cap-nhat.md has "## Lên bản X.Y.Z".
// git runs with argv arrays (no shell string). Run `pnpm lint && pnpm typecheck && pnpm test` before releasing.
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const args = process.argv.slice(2)
const dryRun = args.includes("--dry-run")
const version = (args.find((a) => !a.startsWith("--")) ?? "").replace(/^v/, "")

function fail(msg) {
  console.error(`\n[lỗi] ${msg}`)
  process.exit(1)
}
function ok(msg) {
  console.log(`  [ok] ${msg}`)
}
function git(...argv) {
  const r = spawnSync("git", argv, { cwd: root, encoding: "utf8" })
  if (r.status !== 0)
    fail(`git ${argv.join(" ")}\n${(r.stderr || r.stdout).trim()}`)
  return r.stdout.trim()
}

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
if (!SEMVER.test(version))
  fail("dùng: pnpm release X.Y.Z [--dry-run]   (vd pnpm release 0.1.1)")
const tag = `v${version}`
const cmp = (a, b) => {
  const x = a.split(".").map(Number)
  const y = b.split(".").map(Number)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]
  return 0
}

console.log(`Phát hành ${tag}${dryRun ? " (chạy thử, không đổi gì)" : ""}`)

// git state
const branch = git("rev-parse", "--abbrev-ref", "HEAD")
if (branch !== "main") fail(`đang ở nhánh ${branch}, cần ở main`)
if (git("status", "--porcelain")) fail("còn thay đổi chưa commit (git status)")
git("fetch", "--quiet", "origin", "main", "--tags")
const behind = Number(git("rev-list", "--count", "HEAD..origin/main"))
if (behind > 0)
  fail(`main đang chậm hơn origin/main ${behind} commit: git pull`)
ok("nhánh main sạch, không chậm hơn origin/main")

if (git("tag", "--list", tag)) fail(`tag ${tag} đã có ở máy này`)
if (git("ls-remote", "--tags", "origin", `refs/tags/${tag}`))
  fail(`tag ${tag} đã có trên GitHub (không bao giờ phát hành đè)`)
ok(`tag ${tag} chưa dùng`)

// version
const pkgPath = path.join(root, "package.json")
const pkgText = readFileSync(pkgPath, "utf8")
const current = JSON.parse(pkgText).version
if (cmp(version, current) < 0)
  fail(`${version} nhỏ hơn phiên bản hiện tại ${current}`)
const lastTag = git("tag", "--list", "v*", "--sort=-v:refname").split("\n")[0]
if (lastTag && cmp(version, lastTag.slice(1)) <= 0)
  fail(`${version} phải lớn hơn bản đã phát hành gần nhất ${lastTag}`)
ok(`phiên bản ${current} -> ${version}`)

// notes + docs
const notesPath = path.join(root, "release-notes", `${tag}.md`)
if (!existsSync(notesPath))
  fail(`thiếu release-notes/${tag}.md (viết theo mẫu các bản trước)`)
const firstLine = readFileSync(notesPath, "utf8").split(/\r?\n/)[0] ?? ""
if (!firstLine.includes(`phiên bản ${version}`))
  fail(
    `dòng đầu release-notes/${tag}.md phải có "phiên bản ${version}" (đang là: ${firstLine})`
  )
if (readFileSync(notesPath, "utf8").includes(String.fromCharCode(0x2014)))
  fail(`release-notes/${tag}.md có em dash, thay bằng " - "`)
ok(`release-notes/${tag}.md`)
const capNhat = readFileSync(path.join(root, "docs", "cap-nhat.md"), "utf8")
if (!capNhat.includes(`## Lên bản ${version} `))
  fail(`docs/cap-nhat.md thiếu mục "## Lên bản ${version} (ngày)"`)
ok("docs/cap-nhat.md")

const remote = git("remote", "get-url", "origin")
const repo = remote
  .replace(/\.git$/, "")
  .replace(/^.*github\.com[:/]/, "")
  .trim()

if (dryRun) {
  console.log("\nChạy thử xong: mọi điều kiện đều đạt.")
  process.exit(0)
}

if (current !== version) {
  writeFileSync(
    pkgPath,
    pkgText.replace(/"version":\s*"[^"]*"/, `"version": "${version}"`)
  )
  git("add", "package.json")
  git("commit", "--quiet", "-m", `chore(release): ${tag}`)
  ok(`commit chore(release): ${tag}`)
}
git("tag", "-a", tag, "-m", tag)
ok(`tạo tag ${tag}`)
git("push", "--quiet", "origin", "main")
git("push", "--quiet", "origin", tag)
ok(`đã đẩy main và ${tag} lên ${repo}`)

console.log(`
Xong. GitHub Actions đang build image và tạo bản phát hành (khoảng 30-90 phút):
  https://github.com/${repo}/actions
Khi xong, các máy chủ đã cài thấy ${tag} ở Quản trị -> Cập nhật (tự kiểm tra 6 giờ/lần, hoặc bấm Kiểm tra ngay).`)
