// "1-4, 7, 9-10" from sorted 1-based image numbers (batch details: which images a "Tạo thêm ảnh" prompt made).
// Pure, client + server safe.

export function numberRanges(numbers: readonly number[]): string {
  const out: string[] = []
  let i = 0
  while (i < numbers.length) {
    let j = i
    while (j + 1 < numbers.length && numbers[j + 1] === numbers[j]! + 1) j++
    out.push(j > i ? `${numbers[i]}-${numbers[j]}` : String(numbers[i]))
    i = j + 1
  }
  return out.join(", ")
}
