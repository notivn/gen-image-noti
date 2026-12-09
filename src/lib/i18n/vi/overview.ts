// Chuỗi giao diện tiếng Việt - trang Tổng quan (/).
export const overview = {
  metaTitle: "Tổng quan",
  title: "Tổng quan",
  greeting: (name: string) => `Chào ${name}`,
  description: "Tạo ảnh feedback, ảnh UGC và xem các lô gần đây.",
  newBatch: "Tạo ảnh mới",
  stats: {
    label: "Số liệu hôm nay",
    batchesToday: "Lô hôm nay",
    imagesToday: "Ảnh xong hôm nay",
    running: "Lô đang chạy",
    aiAccounts: "Tài khoản AI hoạt động",
  },
  quickStart: {
    title: "Bắt đầu nhanh",
    feedback: {
      title: "Feedback từ ảnh gốc",
      description: "1 ảnh sản phẩm ra 1-20 ảnh khách hàng chụp khoe.",
    },
    compose: {
      title: "Ghép UGC",
      description:
        "Ghép đồ vật với nhân vật trong Kho thành ảnh người dùng thật.",
    },
    open: (title: string) => `Mở Tạo ảnh: ${title}`,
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
    description: "Tình trạng các tài khoản dùng để tạo ảnh.",
    none: "Chưa có tài khoản AI nào. Thêm tài khoản ChatGPT hoặc Gemini để bắt đầu tạo ảnh.",
    manage: "Quản lý tài khoản AI",
    add: "Thêm tài khoản AI",
    summary: (active: number, total: number) =>
      `${active}/${total} tài khoản đang chạy`,
    needsAttention: (n: number) => `${n} tài khoản cần xử lý`,
    allGood: "Mọi tài khoản đều ổn.",
    imagesToday: (n: number) => `${n} ảnh hôm nay`,
    limitedUntil: (time: string) => `Hết lượt đến ${time}`,
    more: (n: number) => `và ${n} tài khoản khác`,
    providers: { chatgpt: "ChatGPT", gemini: "Gemini" },
  },
  checklist: {
    title: "Chuẩn bị để tạo ảnh",
    description: "Làm lần lượt các bước dưới đây. Bước đã xong được đánh dấu.",
    progress: (done: number, total: number) => `Đã xong ${done}/${total} bước`,
    done: "Đã xong",
    optional: "Tuỳ chọn",
    steps: {
      aiAccount: {
        title: "Thêm tài khoản AI",
        description: "Ít nhất 1 tài khoản ChatGPT hoặc Gemini để tạo ảnh.",
        action: "Thêm tài khoản",
      },
      prompt: {
        title: "Xem lại prompt mẫu",
        description: "Đã có sẵn vài mẫu gợi ý. Sửa cho hợp sản phẩm của bạn.",
        action: "Mở Prompt mẫu",
      },
      logo: {
        title: "Thêm logo",
        description: "Để chèn logo vào ảnh theo lưới 6x6.",
        action: "Thêm logo",
      },
      character: {
        title: "Thêm nhân vật",
        description: "Ảnh người mẫu để dùng trong chế độ Ghép UGC.",
        action: "Thêm nhân vật",
      },
      firstBatch: {
        title: "Tạo lô ảnh đầu tiên",
        description: "Chọn ảnh gốc, prompt mẫu và số lượng, rồi bấm Tạo.",
        action: "Mở Tạo ảnh",
      },
    },
    waitForAdmin:
      "Quản trị viên cần thêm tài khoản AI trước khi bạn tạo ảnh được.",
  },
} as const
