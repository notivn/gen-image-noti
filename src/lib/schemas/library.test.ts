// Library filters (URL search params) and the ?items= list of the zip route.
import { describe, expect, it } from "vitest"

import {
  applyLogoSchema,
  libraryFiltersQuery,
  parseItemIdsParam,
  parseLibraryFilters,
} from "./library"

const ID1 = "0193a4b2-7c00-7000-8000-000000000001"
const ID2 = "0193A4B2-7C00-7000-8000-000000000002"

describe("library filters", () => {
  it("defaults and ignores junk", () => {
    expect(parseLibraryFilters({})).toEqual({
      mode: "all",
      status: "all",
      scope: undefined,
      q: undefined,
    })
    expect(
      parseLibraryFilters({
        mode: "x",
        status: ["error", "done"],
        scope: "team",
        q: "  ",
      })
    ).toEqual({ mode: "all", status: "error", scope: undefined, q: undefined })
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
    })
    const qs = libraryFiltersQuery(f)
    const back = parseLibraryFilters(
      Object.fromEntries(new URLSearchParams(qs.slice(1)))
    )
    expect(back).toEqual(f)
    expect(libraryFiltersQuery({ mode: "all", status: "all" })).toBe("")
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
        override: { row: 0, col: 5, opacity: 0.5 },
      }).success
    ).toBe(true)
    expect(
      applyLogoSchema.safeParse({
        itemIds: [ID1],
        presetId: ID1,
        override: { row: 6, col: 0, opacity: 1 },
      }).success
    ).toBe(false)
    expect(
      applyLogoSchema.safeParse({ itemIds: [], presetId: ID1 }).success
    ).toBe(false)
  })
})
