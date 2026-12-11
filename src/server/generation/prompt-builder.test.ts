// prompt-builder: variations, template placeholders, image order, provider-specific aspect handling.
import { describe, expect, it } from "vitest"

import { COMPOSE_PRODUCTS_MAX } from "@/server/db/enums"
import { createRng } from "@/server/image/rng"

import {
  GEMINI_SIZES,
  MAX_REFERENCE_IMAGES,
  PRODUCT_COLOR,
  PRODUCT_COLOR_CHECK,
  PRODUCT_IDENTITY,
  PRODUCTS_COLOR,
  PRODUCTS_COLOR_CHECK,
  PRODUCTS_IDENTITY,
  aspectSentence,
  assignFreshVariations,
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
  it("background last, after the product refs and the person", () => {
    expect(imageRolesFor("feedback", false, false, true)).toEqual([
      "source",
      "background",
    ])
    expect(imageRolesFor("feedback", true, false, true)).toEqual([
      "product_highlight",
      "product_crop",
      "background",
    ])
    expect(imageRolesFor("compose", false, true, true)).toEqual([
      "product",
      "character",
      "background",
    ])
    // 8 refs allowed since several products: the close-up crop is no longer dropped
    expect(imageRolesFor("compose", true, true, true)).toEqual([
      "product_highlight",
      "product_crop",
      "character",
      "background",
    ])
  })
})

describe("buildPrompt", () => {
  it("background: introduced with its image number and pinned as the location", () => {
    const out = buildPrompt({
      ...base,
      mode: "compose",
      hasMask: true,
      hasCharacter: true,
      hasBackground: true,
      scene: "đang cầm trên tay",
    })
    expect(out.imageRoles).toEqual([
      "product_highlight",
      "product_crop",
      "character",
      "background",
    ])
    expect(out.prompt).toContain("Image 3 shows the person.")
    expect(out.prompt).toContain("Image 4 shows the background location.")
    expect(out.prompt).toContain(
      "Set the photo in the exact location of image 4"
    )
    const none = buildPrompt(base)
    expect(none.prompt).not.toContain("location")
  })

  it("several products: one outlined reference each, numbered, with its name", () => {
    const out = buildPrompt({
      ...base,
      mode: "compose",
      templateBody: null,
      hasMask: false,
      hasCharacter: true,
      hasBackground: true,
      scene: "dạo phố",
      products: [
        { outlined: true, label: "áo sơ mi trắng" },
        { outlined: true, label: "  quần   jean " },
        { outlined: false, label: null },
      ],
    })
    expect(out.imageRoles).toEqual([
      "product_item_1",
      "product_item_2",
      "product_item_3",
      "character",
      "background",
    ])
    expect(out.prompt).toContain(
      "Images 1 to 3 each show one product to use (3 products in total). In each of them the exact product is the object outlined in red"
    )
    expect(out.prompt).toContain("Image 1 is product 1: áo sơ mi trắng.")
    expect(out.prompt).toContain("Image 2 is product 2: quần jean.")
    expect(out.prompt).toContain(
      "Image 3 is product 3 (no outline: the main object of the photo)."
    )
    expect(out.prompt).toContain("Image 4 shows the person.")
    expect(out.prompt).toContain("Image 5 shows the background location.")
    expect(out.prompt).toContain(
      "of the person in image 4 wearing or using all 3 products together, each one clearly visible and recognizable. Scene: dạo phố"
    )
    expect(out.prompt).toContain(PRODUCTS_IDENTITY)
    expect(out.prompt).toContain(PRODUCTS_COLOR)
    expect(out.prompt).not.toContain(PRODUCT_IDENTITY)
    expect(out.prompt).toContain(
      "Do not add the red outlines or the darkening to the output."
    )
    // the colour check stays the last word before the ChatGPT aspect sentence
    const lines = out.prompt.split("\n")
    expect(lines.at(-2)).toBe(PRODUCTS_COLOR_CHECK)
  })

  it("one product in `products` (or feedback mode) keeps the single-product prompt", () => {
    const one = buildPrompt({
      ...base,
      mode: "compose",
      hasMask: true,
      hasCharacter: true,
      products: [{ outlined: true, label: "áo" }],
    })
    expect(one.imageRoles).toEqual([
      "product_highlight",
      "product_crop",
      "character",
    ])
    expect(one.prompt).toContain(PRODUCT_IDENTITY)
    const feedback = buildPrompt({
      ...base,
      products: [{ outlined: true }, { outlined: true }],
    })
    expect(feedback.imageRoles).toEqual(["source"])
  })

  it("6 products + person + background fit the reference limit", () => {
    expect(
      imageRolesFor("compose", false, true, true, COMPOSE_PRODUCTS_MAX)
    ).toHaveLength(MAX_REFERENCE_IMAGES)
  })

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
      "Image 1 shows a product; the exact product is the object outlined in red."
    )
    expect(out.prompt).toContain("The red outline is only a selection marker")
    expect(out.prompt).toContain(
      "Image 2 is a close-up crop of the same product with its true, unedited colors."
    )
    expect(out.prompt).toContain("Image 3 shows the person.")
    expect(out.prompt).toContain("of the person in image 3 using this product.")
    expect(out.prompt).toContain("Scene: đang cầm trên tay ở quán cà phê")
    expect(out.prompt).toContain(
      "Do not add the red outline or the darkening to the output."
    )
  })

  it("color fidelity: always asked, after the template, and re-checked last", () => {
    for (const input of [
      base,
      { ...base, provider: "gemini" as const },
      { ...base, mode: "compose" as const, hasMask: true, hasCharacter: true },
      { ...base, templateBody: null, variation: null },
    ]) {
      const p = buildPrompt(input).prompt
      expect(p).toContain(PRODUCT_IDENTITY)
      expect(p).toContain(PRODUCT_COLOR)
      // the template / variation / note come before the final color check
      const check = p.indexOf(PRODUCT_COLOR_CHECK)
      expect(check).toBeGreaterThan(p.indexOf(PRODUCT_COLOR))
      if (input.variation)
        expect(check).toBeGreaterThan(p.indexOf("Variation for this photo"))
      const tail = p.slice(check + PRODUCT_COLOR_CHECK.length).trim()
      expect(tail === "" || tail.startsWith("Output aspect ratio")).toBe(true)
    }
    expect(buildPrompt(base).prompt).toContain(
      "Image 1 is the original photo of the product; its colors are the product's true colors."
    )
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
    expect(out.prompt).not.toContain("red outline")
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

describe("assignFreshVariations", () => {
  const list = ["a", "b", "c", "d", "e"]
  it("uses the variations the batch has not used yet first", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const out = assignFreshVariations(
        list,
        ["a", "b", "c", null],
        2,
        createRng(seed)
      )
      expect(new Set(out)).toEqual(new Set(["d", "e"]))
    }
  })
  it("fills the rest from the whole list once the unused ones run out", () => {
    const out = assignFreshVariations(list, ["a", "b", "c"], 6, createRng(3))
    expect(out).toHaveLength(6)
    expect(new Set(out.slice(0, 2))).toEqual(new Set(["d", "e"]))
    expect(out.slice(2).every((v) => list.includes(v!))).toBe(true)
  })
  it("no variations: nulls", () => {
    expect(assignFreshVariations([], [], 2, createRng(1))).toEqual([null, null])
  })
})
