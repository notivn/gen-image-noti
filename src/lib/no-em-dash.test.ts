// AGENTS.md rule 3: no em dash (U+2014) in src/ or docs/ - use " - ". Adapted from Ads-Agent-Simple (v0.19.0): the
// literal scan stays (clear line numbers for UI strings), plus a whole-file scan of src/ and docs/ (comments included).
// Display-time net for text the app does not write itself: noEmDash (src/lib/text-safety.ts).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"

import ts from "typescript"
import { describe, expect, it } from "vitest"

import { noEmDash } from "./text-safety"

const DASH = String.fromCharCode(0x2014)
const root = path.resolve(__dirname, "../..")

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n === ".next") continue
    const p = path.join(dir, n)
    if (statSync(p).isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

const rel = (p: string) => path.relative(root, p).split(path.sep).join("/")

const LITERALS = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
  ts.SyntaxKind.JsxText,
])

describe("không dùng ký tự gạch dài", () => {
  it("noEmDash thay mọi gạch dài bằng gạch ngang thường", () => {
    expect(noEmDash(`a ${DASH} b${DASH}c`)).toBe("a - b-c")
    expect(noEmDash("không đổi – en dash")).toBe("không đổi – en dash")
  })

  it("chuỗi hiển thị trong mã nguồn không chứa gạch dài", () => {
    const hits: string[] = []
    for (const f of walk(path.join(root, "src"))) {
      if (!/\.(ts|tsx)$/.test(f) || /\.(test|generated)\.tsx?$/.test(f))
        continue
      const text = readFileSync(f, "utf8")
      if (!text.includes(DASH)) continue
      const sf = ts.createSourceFile(
        f,
        text,
        ts.ScriptTarget.Latest,
        true,
        f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
      )
      const visit = (node: ts.Node) => {
        if (LITERALS.has(node.kind) && node.getText(sf).includes(DASH)) {
          const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
          hits.push(`${rel(f)}:${line + 1}`)
        }
        ts.forEachChild(node, visit)
      }
      visit(sf)
    }
    expect(hits).toEqual([])
  })

  it("AGENTS.md quy tắc 3: không file nào trong src/ và docs/ chứa gạch dài (kể cả comment)", () => {
    const files = ["src", "docs"]
      .map((d) => path.join(root, d))
      .filter((d) => existsSync(d))
      .flatMap((d) => walk(d))
      .filter((p) => /\.(ts|tsx|js|mjs|css|md|json)$/.test(p))
    const hits = files
      .filter((p) => readFileSync(p, "utf8").includes(DASH))
      .map(rel)
    expect(hits).toEqual([])
  })
})
