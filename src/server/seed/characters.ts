// The 6 starter characters of the Kho (owner 2026-12-10: "lưu 6 nhân vật này để làm template của web"). Photos live in
// seed/characters/ (AI-generated multi-angle sheets, see its README). Order = order shown in the Kho (first = newest).
// The `key` is recorded in the activity log, so a starter character an admin deleted is never added again: never
// reuse or rename a key.

export interface SeedCharacter {
  key: string
  name: string
  tags: readonly string[]
  /** file names in seed/characters/, cover first */
  files: readonly string[]
}

export const SEED_CHARACTERS: readonly SeedCharacter[] = [
  {
    key: "character-dang-nam-1",
    name: "Dáng nam 1",
    tags: ["dáng", "nam"],
    files: ["dang-nam-1.jpg"],
  },
  {
    key: "character-chan-dung-nam-1",
    name: "Chân dung nam 1",
    tags: ["chân dung", "nam"],
    files: ["chan-dung-nam-1.jpg"],
  },
  {
    key: "character-dang-nu-1-toc-thang",
    name: "Dáng nữ 1 tóc thẳng",
    tags: ["dáng", "nữ"],
    files: ["dang-nu-1-toc-thang.jpg"],
  },
  {
    key: "character-dang-nu-2-toc-xoan",
    name: "Dáng nữ 2 tóc xoăn",
    tags: ["dáng", "nữ"],
    files: ["dang-nu-2-toc-xoan.jpg"],
  },
  {
    key: "character-chan-dung-nu-1-toc-thang",
    name: "Chân dung nữ 1 tóc thẳng",
    tags: ["chân dung", "nữ"],
    files: ["chan-dung-nu-1-toc-thang.jpg"],
  },
  {
    key: "character-chan-dung-nu-2-toc-xoan",
    name: "Chân dung nữ 2 tóc xoăn",
    tags: ["chân dung", "nữ"],
    files: ["chan-dung-nu-2-toc-xoan.jpg"],
  },
]
