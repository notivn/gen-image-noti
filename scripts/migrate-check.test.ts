// LOW-D11 / F2: the migration journal of the repo is valid (CI runs this with `pnpm test`), the applied-vs-local check
// of scripts/migrate.ts, and the pg-boss schema version the release checklist was written for.
import { readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

import {
  checkApplied,
  journalProblems,
  localMigrationHashes,
  readJournal,
  PGBOSS_SCHEMA_VERSION,
} from "./migrate-check"

const DRIZZLE = path.resolve(import.meta.dirname, "..", "drizzle")

describe("drizzle journal (LOW-D11)", () => {
  it('"when" của drizzle/meta/_journal.json tăng dần nghiêm ngặt (drizzle bỏ qua migration có when không lớn hơn)', () => {
    const entries = readJournal(DRIZZLE)
    expect(entries.length).toBeGreaterThan(0)
    expect(journalProblems(entries)).toEqual([])
    // every entry has its SQL file
    expect(
      localMigrationHashes(DRIZZLE, entries).every((m) =>
        /^[0-9a-f]{64}$/.test(m.hash)
      )
    ).toBe(true)
  })

  it("journalProblems phát hiện when không tăng và tag trùng", () => {
    expect(
      journalProblems([
        { idx: 0, when: 10, tag: "0000_a" },
        { idx: 1, when: 10, tag: "0001_b" },
        { idx: 2, when: 5, tag: "0002_c" },
        { idx: 3, when: 20, tag: "0002_c" },
      ])
    ).toHaveLength(3)
  })

  it("checkApplied: thiếu migration là lỗi, DB đi trước (rollback) và file đổi sau khi áp dụng thì không chặn", () => {
    const local = [
      { tag: "a", hash: "ha" },
      { tag: "b", hash: "hb" },
      { tag: "c", hash: "hc" },
    ]
    expect(checkApplied(["ha", "hb", "hc"], local)).toEqual({
      missing: [],
      changed: [],
      ahead: 0,
    })
    // b skipped (journal "when" out of order)
    expect(checkApplied(["ha", "hc"], local)).toMatchObject({ missing: ["b"] })
    expect(checkApplied(["ha", "hb"], local)).toMatchObject({ missing: ["c"] })
    // database ahead of this image (the updater rolled the app back)
    expect(checkApplied(["ha", "hb", "hc", "hd"], local)).toEqual({
      missing: [],
      changed: [],
      ahead: 1,
    })
    // a file edited after being applied: warning only
    expect(checkApplied(["hA", "hb", "hc"], local)).toEqual({
      missing: [],
      changed: ["a"],
      ahead: 0,
    })
  })
})

describe("pg-boss schema (F2)", () => {
  it("phiên bản schema pg-boss đã cài khớp với phiên bản đã ghi trong checklist phát hành (đổi = không rollback được)", () => {
    const pkg = JSON.parse(
      readFileSync(
        path.resolve(
          import.meta.dirname,
          "..",
          "node_modules",
          "pg-boss",
          "package.json"
        ),
        "utf8"
      )
    ) as { pgboss?: { schema?: number } }
    // A pg-boss upgrade that bumps its schema makes the previous app version unable to start its worker after an
    // updater rollback (14 §5). Update PGBOSS_SCHEMA_VERSION only together with the release note / checklist entry.
    expect(pkg.pgboss?.schema).toBe(PGBOSS_SCHEMA_VERSION)
  })
})
