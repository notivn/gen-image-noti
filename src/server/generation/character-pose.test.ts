import { describe, expect, it } from "vitest"

import { pickCharacterImage } from "./character-pose"

const photos = ["a", "b", "c", "d", "e"]
const batch = "0193a1b2-0000-7000-8000-000000000001"

describe("pickCharacterImage", () => {
  it("returns the only photo (or nothing) without shuffling", () => {
    expect(pickCharacterImage([], batch, 3)).toBeUndefined()
    expect(pickCharacterImage(["x"], batch, 7)).toBe("x")
  })

  it("is deterministic for the same batch and item", () => {
    for (let idx = 0; idx < 12; idx++)
      expect(pickCharacterImage(photos, batch, idx)).toBe(
        pickCharacterImage(photos, batch, idx)
      )
  })

  it("uses every photo once per round of n items", () => {
    for (let round = 0; round < 3; round++) {
      const picked = photos.map((_, k) =>
        pickCharacterImage(photos, batch, round * photos.length + k)
      )
      expect([...picked].sort()).toEqual(photos)
    }
  })

  it("gives different batches different orders", () => {
    const orderOf = (id: string) =>
      photos.map((_, k) => pickCharacterImage(photos, id, k)).join("")
    const orders = new Set(
      Array.from({ length: 20 }, (_, i) =>
        orderOf(`0193a1b2-0000-7000-8000-${String(i).padStart(12, "0")}`)
      )
    )
    expect(orders.size).toBeGreaterThan(5)
  })
})
