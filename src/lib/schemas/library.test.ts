// Library filters (URL search params), the ?items= list of the zip route, the batch name / folder / tag schemas and
// the bulk delete ids.
import { describe, expect, it } from "vitest"

import {
  addTags,
  applyLogoSchema,
  batchIdsSchema,
  batchNameSchema,
  BULK_DELETE_BATCHES_MAX,
  batchTagsSchema,
  folderNameSchema,
  hasActiveFilters,
  libraryFiltersQuery,
  normalizeTag,
  normalizeTags,
  parseItemIdsParam,
  parseLibraryFilters,
  splitTagInput,
  updateBatchInfoSchema,
} from "./library"

/** URLSearchParams -> Next.js searchParams shape (repeated keys become arrays) */
function paramsOf(qs: string): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {}
  for (const [k, v] of new URLSearchParams(qs.replace(/^\?/, ""))) {
    const cur = out[k]
    out[k] = cur === undefined ? v : Array.isArray(cur) ? [...cur, v] : [cur, v]
  }
  return out
}

const ID1 = "0193a4b2-7c00-7000-8000-000000000001"
const ID2 = "0193A4B2-7C00-7000-8000-000000000002"

describe("library filters", () => {
  it("defaults and ignores junk", () => {
    const defaults = {
      mode: "all",
      status: "all",
      scope: undefined,
      q: undefined,
      folder: undefined,
      tags: undefined,
      view: "grid",
    }
    expect(parseLibraryFilters({})).toEqual(defaults)
    expect(
      parseLibraryFilters({
        mode: "x",
        status: ["error", "done"],
        scope: "team",
        q: "  ",
        folder: "../x",
        tag: ["", "   "],
        view: "table",
      })
    ).toEqual({ ...defaults, status: "error" })
  })

  it("round-trips through the query string (defaults omitted)", () => {
    const f = parseLibraryFilters({
      mode: "compose",
      status: "running",
      scope: "all",
      q: "mỹ phẩm",
    })
    expect(f).toEqual({
      mode: "compose",
      status: "running",
      scope: "all",
      q: "mỹ phẩm",
      folder: undefined,
      tags: undefined,
      view: "grid",
    })
    const qs = libraryFiltersQuery(f)
    const back = parseLibraryFilters(
      Object.fromEntries(new URLSearchParams(qs.slice(1)))
    )
    expect(back).toEqual(f)
    expect(libraryFiltersQuery({ mode: "all", status: "all" })).toBe("")
    expect(libraryFiltersQuery({ view: "grid" })).toBe("")
  })

  it("folder, tags (repeated) and the list view round-trip", () => {
    const f = parseLibraryFilters({
      folder: ID2,
      tag: [" Tết  2027 ", "tết 2027", "Son"],
      view: "list",
    })
    expect(f.folder).toBe(ID2.toLowerCase())
    expect(f.tags).toEqual(["Tết 2027", "Son"])
    expect(f.view).toBe("list")
    const qs = libraryFiltersQuery(f)
    expect(qs).toContain("tag=Son")
    expect(qs).toContain("view=list")
    expect(parseLibraryFilters(paramsOf(qs))).toEqual(f)
    expect(parseLibraryFilters({ folder: "none" }).folder).toBe("none")
    expect(parseLibraryFilters({ tag: "one" }).tags).toEqual(["one"])
  })

  it("tag filter drops over-long tags and keeps at most 10", () => {
    const many = Array.from({ length: 14 }, (_, i) => `t${i}`)
    expect(parseLibraryFilters({ tag: many }).tags).toHaveLength(10)
    expect(parseLibraryFilters({ tag: ["x".repeat(31)] }).tags).toBeUndefined()
  })

  it("hasActiveFilters ignores scope and view", () => {
    expect(hasActiveFilters({ scope: "all", view: "list" })).toBe(false)
    expect(hasActiveFilters({ folder: "none" })).toBe(true)
    expect(hasActiveFilters({ tags: ["a"] })).toBe(true)
  })
})

describe("tag normalization", () => {
  it("collapses spaces, trims, drops empties, de-duplicates case-insensitively (first wins)", () => {
    expect(normalizeTag("  Tết \t  2027 ")).toBe("Tết 2027")
    expect(
      normalizeTags(["Son", " son ", "", "SON", "Mỹ phẩm", "mỹ  phẩm"])
    ).toEqual(["Son", "Mỹ phẩm"])
    expect(normalizeTags(["Đỏ", "đỏ"])).toEqual(["Đỏ"])
  })

  it("splits typed / pasted text on commas, semicolons and new lines", () => {
    expect(splitTagInput("a, b;c\n a ,")).toEqual(["a", "b", "c"])
  })

  it("batchTagsSchema: max 10 tags, each 1..30 chars, after de-duplication", () => {
    const ok = batchTagsSchema.safeParse(["A", "a", " b "])
    expect(ok.success && ok.data).toEqual(["A", "b"])
    // 11 spellings of 10 distinct tags is fine
    const ten = Array.from({ length: 10 }, (_, i) => `tag ${i}`)
    expect(batchTagsSchema.safeParse([...ten, "TAG 0"]).success).toBe(true)
    expect(batchTagsSchema.safeParse([...ten, "tag 10"]).success).toBe(false)
    expect(batchTagsSchema.safeParse(["x".repeat(30)]).success).toBe(true)
    expect(batchTagsSchema.safeParse(["x".repeat(31)]).success).toBe(false)
  })
})

describe("addTags (tag input)", () => {
  it("adds typed tags, keeps the existing spelling, refuses too-long tags", () => {
    expect(addTags(["Son"], "son, Tết")).toEqual({
      tags: ["Son", "Tết"],
      error: null,
    })
    const long = addTags(["a"], "x".repeat(31))
    expect(long.tags).toEqual(["a"])
    expect(long.error).toMatch(/30/)
  })

  it("stops at 10 tags with an error", () => {
    const nine = Array.from({ length: 9 }, (_, i) => `t${i}`)
    const res = addTags(nine, "x, y")
    expect(res.tags).toHaveLength(10)
    expect(res.error).toMatch(/10/)
  })
})

describe("batch name / folder name", () => {
  it("batch name: trimmed, empty = null, max 120", () => {
    expect(batchNameSchema.parse("  Lô  Tết ")).toBe("Lô Tết")
    expect(batchNameSchema.parse("   ")).toBeNull()
    expect(batchNameSchema.parse(null)).toBeNull()
    expect(batchNameSchema.safeParse("x".repeat(120)).success).toBe(true)
    expect(batchNameSchema.safeParse("x".repeat(121)).success).toBe(false)
  })

  it("folder name: required, max 60", () => {
    expect(folderNameSchema.parse("  Khách  A ")).toBe("Khách A")
    expect(folderNameSchema.safeParse("  ").success).toBe(false)
    expect(folderNameSchema.safeParse("x".repeat(61)).success).toBe(false)
  })

  it("updateBatchInfoSchema: folder may be null", () => {
    const r = updateBatchInfoSchema.safeParse({
      batchId: ID1,
      name: "",
      folderId: null,
      tags: [],
    })
    expect(r.success && r.data).toEqual({
      batchId: ID1,
      name: null,
      folderId: null,
      tags: [],
    })
  })
})

describe("parseItemIdsParam", () => {
  it("empty = every image; ids are validated, lower-cased and de-duplicated", () => {
    expect(parseItemIdsParam(null)).toEqual([])
    expect(parseItemIdsParam("")).toEqual([])
    expect(parseItemIdsParam(`${ID1}, ${ID2},${ID1}`)).toEqual([
      ID1,
      ID2.toLowerCase(),
    ])
  })

  it("rejects anything that is not a uuid, or too many ids", () => {
    expect(parseItemIdsParam(`${ID1},../../etc`)).toBeNull()
    expect(
      parseItemIdsParam(Array.from({ length: 21 }, () => ID1).join(","))
    ).toBeNull()
  })
})

describe("applyLogoSchema", () => {
  it("accepts a preset and an optional admin override", () => {
    expect(
      applyLogoSchema.safeParse({ itemIds: [ID1], presetId: ID1 }).success
    ).toBe(true)
    expect(
      applyLogoSchema.safeParse({
        itemIds: [ID1],
        presetId: ID1,
        override: { x: 0.5, y: 0.95, opacity: 0.5 },
      }).success
    ).toBe(true)
    expect(
      applyLogoSchema.safeParse({
        itemIds: [ID1],
        presetId: ID1,
        override: { x: 1.2, y: 0, opacity: 1 },
      }).success
    ).toBe(false)
    expect(
      applyLogoSchema.safeParse({ itemIds: [], presetId: ID1 }).success
    ).toBe(false)
  })
})

describe("bulk delete of batches", () => {
  it("lower-cases and de-duplicates the ids", () => {
    expect(
      batchIdsSchema.parse({ batchIds: [ID1, ID2, ID2.toLowerCase(), ID1] })
    ).toEqual({ batchIds: [ID1, ID2.toLowerCase()] })
  })

  it("needs 1..100 valid ids", () => {
    const empty = batchIdsSchema.safeParse({ batchIds: [] })
    expect(empty.success).toBe(false)
    expect(empty.error?.issues[0]?.message).toBe("Chọn ít nhất một lô.")
    const many = Array.from(
      { length: BULK_DELETE_BATCHES_MAX + 1 },
      (_, i) => `0193a4b2-7c00-7000-8000-${String(i).padStart(12, "0")}`
    )
    expect(batchIdsSchema.safeParse({ batchIds: many }).success).toBe(false)
    expect(
      batchIdsSchema.safeParse({ batchIds: many.slice(0, 100) }).success
    ).toBe(true)
    expect(batchIdsSchema.safeParse({ batchIds: ["nope"] }).success).toBe(false)
  })
})
