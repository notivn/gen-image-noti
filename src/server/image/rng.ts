// Seeded PRNG helpers for deterministic image post-processing (EXIF choice,
// fake renders). Pure; never use for anything security related.

/** Returns floats in [0, 1). Same signature as `Math.random`. */
export type Rng = () => number

/** mulberry32: tiny, fast, good enough for picking profiles. */
export function createRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Mixes several integers into one 32-bit seed (murmur3 finalizer style). */
export function mixSeed(...parts: number[]): number {
  let h = 0x9e3779b9
  for (const part of parts) {
    let k = Math.trunc(part) >>> 0
    k = Math.imul(k ^ (k >>> 16), 0x85ebca6b)
    k = Math.imul(k ^ (k >>> 13), 0xc2b2ae35)
    k ^= k >>> 16
    h = Math.imul(h ^ k, 0x27d4eb2f) >>> 0
    h ^= h >>> 15
  }
  return h >>> 0
}

/** Derives a 32-bit seed from an arbitrary string (FNV-1a). */
export function seedFromString(value: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}
