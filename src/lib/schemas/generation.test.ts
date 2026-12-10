// /studio query string pre-fill (parseStudioPrefill) and the createBatch schema rules the form relies on.
import { describe, expect, it } from "vitest"

import { createBatchSchema, parseStudioPrefill } from "./generation"

const ID = "0b6f5c1e-3c1f-4a59-9d1e-2f3a4b5c6d7e"

describe("parseStudioPrefill", () => {
  it("reads mode, template, count, character, background and from", () => {
    expect(
      parseStudioPrefill({
        mode: "compose",
        template: ID,
        count: "8",
        character: ID,
        background: ID,
        from: ID,
      })
    ).toEqual({
      mode: "compose",
      templateId: ID,
      count: 8,
      characterId: ID,
      backgroundId: ID,
      fromBatchId: ID,
    })
  })

  it("ignores invalid values", () => {
    expect(
      parseStudioPrefill({
        mode: "x",
        template: "nope",
        count: "50",
        background: "nope",
        from: ["not-a-uuid", ID],
      })
    ).toEqual({
      mode: "feedback",
      templateId: null,
      count: null,
      characterId: null,
      backgroundId: null,
      fromBatchId: null,
    })
    expect(parseStudioPrefill({ count: "2.5" }).count).toBeNull()
    expect(parseStudioPrefill({ from: [ID] }).fromBatchId).toBe(ID)
  })
})

describe("createBatchSchema", () => {
  it("compose needs a product, a character and a scene", () => {
    const r = createBatchSchema.safeParse({
      mode: "compose",
      count: 2,
      aspect: "1:1",
      providerPref: "auto",
    })
    expect(r.success).toBe(false)
    const paths = r.error!.issues.map((i) => i.path[0])
    expect(paths).toEqual(
      expect.arrayContaining(["productAssetId", "characterId", "scene"])
    )
  })
})
