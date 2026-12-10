// Which sample photo (pose) of a character an item of a batch uses. Every round of n items (n = photos) is a fresh
// seeded shuffle of the photos, so poses spread evenly over the batch, two batches get different orders, and a retry
// or regenerate of item `idx` keeps its pose (same batch id + idx -> same photo while the photo list is unchanged).
import { createRng, mixSeed, seedFromString } from "@/server/image/rng"

export function pickCharacterImage<T>(
  images: readonly T[],
  batchId: string,
  idx: number
): T | undefined {
  const n = images.length
  if (n <= 1) return images[0]
  const i = Math.max(0, Math.trunc(idx))
  const round = Math.floor(i / n)
  const rng = createRng(mixSeed(seedFromString(batchId), round))
  const order = images.map((_, k) => k)
  for (let k = n - 1; k > 0; k--) {
    const j = Math.floor(rng() * (k + 1))
    ;[order[k], order[j]] = [order[j]!, order[k]!]
  }
  return images[order[i % n]!]
}
