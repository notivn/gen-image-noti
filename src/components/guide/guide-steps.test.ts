import { describe, expect, it } from "vitest"

import { guideSteps, nextGuideStep, type GuideState } from "./guide-steps"

const empty: GuideState = {
  isAdmin: false,
  characters: 0,
  backgrounds: 0,
  templates: 0,
  starred: 0,
  batches: 0,
  logos: 0,
  aiAccounts: 0,
}

describe("guideSteps (Hướng dẫn)", () => {
  it("bước đầu tiên là tạo nhân vật mẫu, ảnh nền là tuỳ chọn ngay sau đó", () => {
    const steps = guideSteps(empty)
    expect(steps.map((s) => s.key)).toEqual([
      "character",
      "background",
      "prompt",
      "studio",
      "library",
      "logo",
    ])
    expect(steps.map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6])
    expect(steps[0]!.optional).toBe(false)
    expect(steps[1]!.optional).toBe(true)
    expect(nextGuideStep(steps)?.key).toBe("character")
  })

  it("có nhân vật thì bước tiếp theo là tạo ảnh; bước tuỳ chọn không chặn", () => {
    const steps = guideSteps({ ...empty, characters: 6 })
    expect(steps[0]!.done).toBe(true)
    expect(steps[0]!.count).toBe(6)
    expect(nextGuideStep(steps)?.key).toBe("studio")
  })

  it("xong các bước bắt buộc thì không còn bước đề xuất", () => {
    const steps = guideSteps({ ...empty, characters: 1, batches: 2 })
    expect(nextGuideStep(steps)).toBeNull()
  })

  it("logo: quản trị viên tới trang thêm logo, nhân viên tới tab Logo", () => {
    expect(guideSteps({ ...empty, isAdmin: true }).at(-1)!.href).toBe(
      "/assets/logos/new"
    )
    expect(guideSteps(empty).at(-1)!.href).toBe("/assets?tab=logos")
  })
})
