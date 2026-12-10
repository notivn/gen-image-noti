import { describe, expect, it } from "vitest"

import { filterItems, foldText, matchesFilter, tagCounts } from "./tag-filter"

const lan = { name: "Chị Lan văn phòng", tags: ["Nữ", "25-30 tuổi", "Công sở"] }
const minh = { name: "Anh Minh", tags: ["Nam", "Thể thao"], text: "đạp xe" }

describe("tag filter", () => {
  it("folds case and Vietnamese accents", () => {
    expect(foldText("  Đỗ  Thị LAN ")).toBe("do thi lan")
  })

  it("searches name, tags and extra text without accents, every word", () => {
    expect(matchesFilter(lan, "chi lan", [])).toBe(true)
    expect(matchesFilter(lan, "cong so", [])).toBe(true)
    expect(matchesFilter(lan, "lan nam", [])).toBe(false)
    expect(matchesFilter(minh, "dap xe", [])).toBe(true)
  })

  it("requires every selected tag (any case / accents)", () => {
    expect(matchesFilter(lan, "", ["nu", "CÔNG SỞ"])).toBe(true)
    expect(matchesFilter(lan, "", ["Nữ", "Nam"])).toBe(false)
    expect(filterItems([lan, minh], "", ["Nam"])).toEqual([minh])
    expect(filterItems([lan, minh], "", [])).toHaveLength(2)
  })

  it("counts tags, most used first", () => {
    expect(
      tagCounts([lan, minh, { tags: ["nữ", "Nam", " "] }]).slice(0, 2)
    ).toEqual([
      { tag: "Nam", count: 2 },
      { tag: "Nữ", count: 2 },
    ])
  })
})
