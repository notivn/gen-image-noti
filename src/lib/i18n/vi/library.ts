// Chuỗi giao diện tiếng Việt - Thư viện (/library, /library/[batchId]).
export const library = {
  metaTitle: "Thư viện",
  title: "Thư viện",
  description: "Các lô ảnh đã tạo. Bấm vào một lô để xem, tải và chèn logo.",
  newBatch: "Tạo ảnh mới",
  listLabel: "Danh sách lô ảnh",
  modes: {
    feedback: "Feedback",
    compose: "Ghép UGC",
  },
  card: {
    progress: (done: number, total: number) => `${done}/${total} ảnh`,
    failed: (n: number) => `${n} lỗi`,
    by: (name: string) => `bởi ${name}`,
    open: (title: string) => `Mở lô ${title}`,
    untitled: "Lô ảnh",
  },
  empty: {
    title: "Thư viện còn trống",
    description: "Ảnh bạn tạo sẽ nằm ở đây, nhóm theo từng lô.",
    action: "Tạo lô ảnh đầu tiên",
  },
  batch: {
    metaTitle: "Lô ảnh",
    back: "Thư viện",
    createdAt: "Tạo lúc",
    count: "Số ảnh",
    aspect: "Tỉ lệ",
    provider: "Nhà cung cấp",
    createMore: "Tạo thêm giống lô này",
    itemsLabel: "Ảnh trong lô",
    itemAlt: (n: number) => `Ảnh ${n}`,
    pending: "Ảnh sẽ hiện ở đây ngay khi xong.",
  },
  providers: {
    auto: "Tự động",
    chatgpt: "ChatGPT",
    gemini: "Gemini",
  },
} as const
