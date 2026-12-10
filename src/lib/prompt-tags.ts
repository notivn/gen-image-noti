// Standard labels of prompt templates (giới tính / ngành hàng / cách dùng): the template editor offers them as ticks,
// the seeded prompt library uses exactly these strings, the studio filters by them. Admins may still type others.
export const PROMPT_TAG_GROUPS = [
  { label: "Giới tính", tags: ["Nữ", "Nam", "Unisex"] },
  {
    label: "Ngành hàng",
    tags: [
      "Thời trang",
      "Giày dép",
      "Túi xách",
      "Phụ kiện",
      "Trang sức",
      "Chăm sóc da",
      "Trang điểm",
      "Nước hoa",
      "Chăm sóc tóc",
      "Chăm sóc cơ thể",
      "Thực phẩm chức năng",
      "Thực phẩm",
      "Đồ uống",
      "Đồ gia dụng",
      "Đồ bếp",
      "Mẹ và bé",
      "Công nghệ",
      "Thể thao",
    ],
  },
  {
    label: "Cách dùng",
    tags: [
      "Mặc",
      "Đeo",
      "Bôi lên da",
      "Xịt",
      "Gội / xả",
      "Uống",
      "Ăn",
      "Cầm tay",
      "Dùng trong nhà",
      "Mở hộp",
      "Selfie gương",
      "Review",
    ],
  },
] as const satisfies readonly { label: string; tags: readonly string[] }[]

export const PROMPT_TAGS: readonly string[] = PROMPT_TAG_GROUPS.flatMap(
  (g) => g.tags
)

/** Chip order in the studio: standard labels in group order, then any other label alphabetically. */
export function sortPromptTags<T extends { tag: string }>(items: T[]): T[] {
  const rank = (tag: string) => {
    const i = PROMPT_TAGS.indexOf(tag)
    return i === -1 ? PROMPT_TAGS.length : i
  }
  return [...items].sort(
    (a, b) => rank(a.tag) - rank(b.tag) || a.tag.localeCompare(b.tag, "vi")
  )
}
