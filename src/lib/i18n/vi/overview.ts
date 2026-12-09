// Chuỗi giao diện tiếng Việt - trang Tổng quan (/).
export const overview = {
  metaTitle: "Tổng quan",
  title: "Tổng quan",
  greeting: (name: string) => `Chào ${name}`,
  description: "Tạo ảnh feedback, ảnh UGC và xem các lô gần đây.",
  newBatch: "Tạo ảnh mới",
  stats: {
    batchesToday: "Lô hôm nay",
    imagesToday: "Ảnh xong hôm nay",
    running: "Lô đang chạy",
    aiAccounts: "Tài khoản AI hoạt động",
  },
  recent: {
    title: "Lô gần đây",
    viewAll: "Xem tất cả",
    emptyTitle: "Chưa có lô ảnh nào",
    emptyDescription:
      "Chọn 1 ảnh gốc và 1 prompt mẫu, hệ thống tạo 1-20 ảnh feedback khác nhau.",
    emptyAction: "Tạo lô ảnh đầu tiên",
  },
  aiHealth: {
    title: "Tài khoản AI",
    none: "Chưa có tài khoản AI nào. Thêm tài khoản ChatGPT hoặc Gemini để bắt đầu tạo ảnh.",
    manage: "Quản lý tài khoản AI",
  },
} as const
