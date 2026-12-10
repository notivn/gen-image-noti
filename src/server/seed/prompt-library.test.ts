// Prompt library: content rules (size, unique keys / names, controlled tags, schema limits, honest wording, no
// placeholders, compose bodies name both reference images). Pure data checks, no DB.
import { describe, expect, it } from "vitest"

import { ASPECT_RATIOS } from "@/server/db/enums"
import {
  PROMPT_BODY_MAX,
  PROMPT_DESCRIPTION_MAX,
  PROMPT_NAME_MAX,
  promptTemplateSchema,
  VARIATION_MAX_LENGTH,
  VARIATIONS_MAX,
} from "@/lib/schemas/assets"

import { PROMPT_LIBRARY, PROMPT_TAG_GROUPS } from "./prompt-library"

const EM_DASH = String.fromCharCode(0x2014)

function groupTags(label: string): readonly string[] {
  const group = PROMPT_TAG_GROUPS.find((g) => g.label === label)
  if (!group) throw new Error(`missing tag group ${label}`)
  return group.tags
}

const GENDER = groupTags("Giới tính")
const CATEGORY = groupTags("Ngành hàng")
const USAGE = groupTags("Cách dùng")
const ALL_TAGS = new Set<string>(PROMPT_TAG_GROUPS.flatMap((g) => g.tags))

function allText(t: (typeof PROMPT_LIBRARY)[number]): string {
  return [t.name, t.description, t.body, ...t.variations, ...t.tags].join("\n")
}

describe("PROMPT_LIBRARY", () => {
  it("has 48-55 templates with unique lib- keys and unique names", () => {
    expect(PROMPT_LIBRARY.length).toBeGreaterThanOrEqual(48)
    expect(PROMPT_LIBRARY.length).toBeLessThanOrEqual(55)
    for (const t of PROMPT_LIBRARY) expect(t.key).toMatch(/^lib-[a-z0-9-]+$/)
    expect(new Set(PROMPT_LIBRARY.map((t) => t.key)).size).toBe(
      PROMPT_LIBRARY.length
    )
    expect(new Set(PROMPT_LIBRARY.map((t) => t.name)).size).toBe(
      PROMPT_LIBRARY.length
    )
  })

  it("uses only the controlled tags: 1 gender, 1-2 categories, 1-2 usages", () => {
    for (const t of PROMPT_LIBRARY) {
      expect(new Set(t.tags).size, t.key).toBe(t.tags.length)
      for (const tag of t.tags)
        expect(ALL_TAGS.has(tag), `${t.key}: ${tag}`).toBe(true)
      expect(t.tags.filter((x) => GENDER.includes(x)).length, t.key).toBe(1)
      const cats = t.tags.filter((x) => CATEGORY.includes(x)).length
      expect(cats, t.key).toBeGreaterThanOrEqual(1)
      expect(cats, t.key).toBeLessThanOrEqual(2)
      const uses = t.tags.filter((x) => USAGE.includes(x)).length
      expect(uses, t.key).toBeGreaterThanOrEqual(1)
      expect(uses, t.key).toBeLessThanOrEqual(2)
    }
  })

  it("respects the prompt template limits and passes the form schema", () => {
    for (const t of PROMPT_LIBRARY) {
      expect(t.name.length, t.key).toBeLessThanOrEqual(PROMPT_NAME_MAX)
      expect(t.description.length, t.key).toBeGreaterThan(0)
      expect(t.description.length, t.key).toBeLessThanOrEqual(
        PROMPT_DESCRIPTION_MAX
      )
      expect(t.body.trim().length, t.key).toBeGreaterThanOrEqual(10)
      expect(t.body.length, t.key).toBeLessThanOrEqual(PROMPT_BODY_MAX)
      expect(t.variations.length, t.key).toBeLessThanOrEqual(VARIATIONS_MAX)
      for (const v of t.variations) {
        expect(v.trim().length, t.key).toBeGreaterThan(0)
        expect(v.length, t.key).toBeLessThanOrEqual(VARIATION_MAX_LENGTH)
      }
      expect(t.defaultCount, t.key).toBe(4)
      expect(ASPECT_RATIOS, t.key).toContain(t.defaultAspect)
      const parsed = promptTemplateSchema.safeParse({
        ...t,
        providerPref: "auto",
        active: true,
      })
      expect(parsed.success, t.key).toBe(true)
    }
  })

  it("has 6-10 distinct variations per template", () => {
    for (const t of PROMPT_LIBRARY) {
      expect(t.variations.length, t.key).toBeGreaterThanOrEqual(6)
      expect(t.variations.length, t.key).toBeLessThanOrEqual(10)
      const normalized = t.variations.map((v) => v.trim().toLowerCase())
      expect(new Set(normalized).size, t.key).toBe(t.variations.length)
    }
  })

  it("has no em dash, no placeholders, no AI-detection or medical claims", () => {
    for (const t of PROMPT_LIBRARY) {
      const text = allText(t)
      expect(text, t.key).not.toContain(EM_DASH)
      expect(text, t.key).not.toContain("{{")
      expect(text.toLowerCase(), t.key).not.toMatch(
        /undetect|detector|synthid|not ai|no ai|bypass|100%/
      )
      expect(text.toLowerCase(), t.key).not.toMatch(
        /\b(cure|cures|heal|heals|treat|treats|treatment|before and after|before\/after)\b/
      )
      expect(`${t.name} ${t.description}`.toLowerCase(), t.key).not.toMatch(
        /(^|[\s,.])(trị|chữa)([\s,.]|$)/u
      )
    }
  })

  it("covers both modes with at least 12 compose templates naming both reference images", () => {
    const compose = PROMPT_LIBRARY.filter((t) => t.mode === "compose")
    const feedback = PROMPT_LIBRARY.filter((t) => t.mode === "feedback")
    expect(compose.length).toBeGreaterThanOrEqual(12)
    expect(feedback.length).toBeGreaterThan(compose.length)
    for (const t of compose) {
      expect(t.body, t.key).toContain("character reference image")
      expect(t.body, t.key).toContain("product reference image")
    }
  })
})
