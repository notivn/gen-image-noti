// prompt-builder: variations, template placeholders, image order, provider-specific aspect handling.
import { describe, expect, it } from "vitest"

import { createRng } from "@/server/image/rng"

import {
  GEMINI_SIZES,
  aspectSentence,
  assignVariations,
  buildPrompt,
  cleanUserText,
  imageRolesFor,
  renderTemplateBody,
  shuffle,
  sizeFor,
  type PromptInput,
} from "./prompt-builder"

const base: PromptInput = {
  mode: "feedback",
  provider: "chatgpt",
  aspect: "4:5",
  templateBody: "Natural light, slightly imperfect framing.",
  variation: "close-up from above",
  note: null,
  scene: null,
  hasMask: false,
  hasCharacter: false,
}

describe("assignVariations", () => {
  const list = ["a", "b", "c", "d", "e"]

  it("never repeats while count <= number of variations", () => {
    for (let seed = 1; seed < 50; seed++) {
      const out = assignVariations(list, 5, createRng(seed))
      expect(new Set(out).size).toBe(5)
      expect(out.slice().sort()).toEqual(list)
    }
  })

  it("is deterministic for a seed and differs across seeds", () => {
    const a = assignVariations(list, 4, createRng(7))
    expect(assignVariations(list, 4, createRng(7))).toEqual(a)
    const others = new Set(
      [1, 2, 3, 4, 5, 6].map((s) =>
        assignVariations(list, 4, createRng(s)).join()
      )
    )
    expect(others.size).toBeGreaterThan(1)
  })

  it("cycles blocks when count > variations, every variation used evenly, no back-to-back repeat", () => {
    for (let seed = 1; seed < 30; seed++) {
      const out = assignVariations(list, 12, createRng(seed))
      expect(out).toHaveLength(12)
      for (const v of list) {
        const n = out.filter((x) => x === v).length
        expect(n).toBeGreaterThanOrEqual(2)
        expect(n).toBeLessThanOrEqual(3)
      }
      for (let i = 1; i < out.length; i++) expect(out[i]).not.toBe(out[i - 1])
    }
  })

  it("ignores blanks and duplicates; empty list gives nulls", () => {
    expect(assignVariations(["", "  "], 3, createRng(1))).toEqual([
      null,
      null,
      null,
    ])
    const out = assignVariations(["x", "x", " y "], 2, createRng(3))
    expect(out.slice().sort()).toEqual(["x", "y"])
  })

  it("single variation repeats", () => {
    expect(assignVariations(["only"], 3, createRng(1))).toEqual([
      "only",
      "only",
      "only",
    ])
  })
})

describe("shuffle", () => {
  it("returns a permutation without touching the input", () => {
    const input = [1, 2, 3, 4]
    const out = shuffle(input, createRng(9))
    expect(out.slice().sort()).toEqual([1, 2, 3, 4])
    expect(input).toEqual([1, 2, 3, 4])
  })
})

describe("renderTemplateBody", () => {
  it("fills placeholders with any spacing/case and drops unknown ones", () => {
    expect(
      renderTemplateBody("A {{ note }} / {{SCENE}} / {{aspect}} / {{other}}.", {
        note: "n",
        scene: "s",
        aspect: "9:16",
      })
    ).toBe("A n / s / 9:16 / .")
  })
})

describe("cleanUserText", () => {
  it("removes control characters, collapses whitespace and caps length", () => {
    expect(cleanUserText("  a\u0000b \n\t c  ")).toBe("a b c")
    expect(cleanUserText("x".repeat(2000))).toHaveLength(1000)
    expect(cleanUserText(null)).toBe("")
  })
})

describe("aspect helpers", () => {
  it("aspect sentence and sizes", () => {
    expect(aspectSentence("4:5")).toBe("Output aspect ratio 4:5 (portrait).")
    expect(aspectSentence("16:9")).toBe("Output aspect ratio 16:9 (landscape).")
    expect(sizeFor("9:16")).toEqual({ width: 1080, height: 1920 })
    for (const [aspect, size] of Object.entries(GEMINI_SIZES)) {
      const [w, h] = size.split("x").map(Number)
      const [aw, ah] = aspect.split(":").map(Number)
      expect(Math.abs(w! / h! - aw! / ah!)).toBeLessThan(0.01)
    }
  })
})

describe("imageRolesFor", () => {
  it("feedback: source, or highlight + crop with a mask", () => {
    expect(imageRolesFor("feedback", false, false)).toEqual(["source"])
    expect(imageRolesFor("feedback", true, false)).toEqual([
      "product_highlight",
      "product_crop",
    ])
  })
  it("compose: highlight, crop, character (max 3, in that order)", () => {
    expect(imageRolesFor("compose", true, true)).toEqual([
      "product_highlight",
      "product_crop",
      "character",
    ])
    expect(imageRolesFor("compose", false, true)).toEqual([
      "product",
      "character",
    ])
  })
})

describe("buildPrompt", () => {
  it("ChatGPT: aspect sentence at the end, no size", () => {
    const out = buildPrompt(base)
    expect(out.size).toBeUndefined()
    expect(
      out.prompt.trim().endsWith("Output aspect ratio 4:5 (portrait).")
    ).toBe(true)
    expect(out.prompt).toContain(
      "Variation for this photo: close-up from above"
    )
    expect(out.prompt).toContain("Natural light, slightly imperfect framing.")
    expect(out.imageRoles).toEqual(["source"])
  })

  it("Gemini: size WxH, no aspect sentence", () => {
    const out = buildPrompt({ ...base, provider: "gemini" })
    expect(out.size).toBe("1080x1350")
    expect(out.prompt).not.toContain("Output aspect ratio")
  })

  it("note: appended when the template has no {{note}}, inlined otherwise", () => {
    const appended = buildPrompt({ ...base, note: "nữ 25 tuổi, văn phòng" })
    expect(appended.prompt).toContain("Additional notes: nữ 25 tuổi, văn phòng")
    const inlined = buildPrompt({
      ...base,
      templateBody: "Person: {{note}}.",
      note: "nữ 25 tuổi",
    })
    expect(inlined.prompt).toContain("Person: nữ 25 tuổi.")
    expect(inlined.prompt).not.toContain("Additional notes")
  })

  it("compose with mask + character: red-highlight frame, scene kept verbatim, image numbers match", () => {
    const out = buildPrompt({
      ...base,
      mode: "compose",
      provider: "gemini",
      hasMask: true,
      hasCharacter: true,
      scene: "đang cầm trên tay ở quán cà phê",
      templateBody: "Candid, no studio light.",
    })
    expect(out.imageRoles).toEqual([
      "product_highlight",
      "product_crop",
      "character",
    ])
    expect(out.prompt).toContain(
      "Image 1 shows a product; the exact product is the object outlined/highlighted in red."
    )
    expect(out.prompt).toContain(
      "Image 2 is a close-up crop of the same product."
    )
    expect(out.prompt).toContain("Image 3 shows the person.")
    expect(out.prompt).toContain("of the person in image 3 using this product.")
    expect(out.prompt).toContain("Scene: đang cầm trên tay ở quán cà phê")
    expect(out.prompt).toContain("Do not add the red highlight to the output.")
  })

  it("compose without mask: product then character", () => {
    const out = buildPrompt({
      ...base,
      mode: "compose",
      hasCharacter: true,
      scene: "selfie",
    })
    expect(out.imageRoles).toEqual(["product", "character"])
    expect(out.prompt).toContain("Image 2 shows the person.")
    expect(out.prompt).not.toContain("red highlight")
  })

  it("scene placeholder in the template is not duplicated", () => {
    const out = buildPrompt({
      ...base,
      mode: "compose",
      hasCharacter: true,
      scene: "unbox",
      templateBody: "The person is {{scene}}.",
    })
    expect(out.prompt).toContain("The person is unbox.")
    expect(out.prompt).not.toContain("Scene: unbox")
  })

  it("no template and no variation still gives a usable prompt", () => {
    const out = buildPrompt({ ...base, templateBody: null, variation: null })
    expect(out.prompt).toContain("featuring this product")
    expect(out.prompt).not.toContain("Variation")
  })

  it("is deterministic", () => {
    expect(buildPrompt(base)).toEqual(buildPrompt(base))
  })
})
