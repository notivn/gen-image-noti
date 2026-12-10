// Client-side search + label filter for short lists (characters, prompt templates). Search ignores case and
// Vietnamese accents ("chi lan" finds "Chị Lan"); every selected label must be on the item (AND).
// Pure, shared by the Kho, the studio pickers and their tests.

/** lower case, accents removed (đ -> d), spaces collapsed */
export function foldText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
}

export interface Filterable {
  name: string
  tags: readonly string[]
  /** extra searchable text (description...) */
  text?: string
}

export function matchesFilter(
  item: Filterable,
  query: string,
  selectedTags: readonly string[]
): boolean {
  if (selectedTags.length) {
    const have = new Set(item.tags.map(foldText))
    if (!selectedTags.every((tag) => have.has(foldText(tag)))) return false
  }
  const q = foldText(query)
  if (!q) return true
  const hay = foldText([item.name, ...item.tags, item.text ?? ""].join(" "))
  return q.split(" ").every((word) => hay.includes(word))
}

export function filterItems<T extends Filterable>(
  items: readonly T[],
  query: string,
  selectedTags: readonly string[]
): T[] {
  return items.filter((item) => matchesFilter(item, query, selectedTags))
}

/** Labels used by the items, most used first then alphabetical (first spelling kept), with counts. */
export function tagCounts(
  items: readonly { tags: readonly string[] }[]
): { tag: string; count: number }[] {
  const map = new Map<string, { tag: string; count: number }>()
  for (const item of items)
    for (const tag of new Set(item.tags.map((x) => x.trim()).filter(Boolean))) {
      const key = foldText(tag)
      const cur = map.get(key)
      if (cur) cur.count++
      else map.set(key, { tag, count: 1 })
    }
  return [...map.values()].sort(
    (a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "vi")
  )
}
