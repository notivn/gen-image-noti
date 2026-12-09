// Chuỗi giao diện tiếng Việt - Kho (/assets?tab=characters|logos|prompts).
export const assets = {
  metaTitle: "Kho",
  title: "Kho",
  description: "Nhân vật, logo và prompt mẫu dùng lại khi tạo ảnh.",
  tabsLabel: "Mục trong Kho",
  tabs: {
    characters: "Nhân vật",
    logos: "Logo",
    prompts: "Prompt mẫu",
  },
  characters: {
    emptyTitle: "Chưa có nhân vật nào",
    emptyDescription:
      "Thêm ảnh người mẫu (giới tính, độ tuổi, phong cách) để ghép với đồ vật trong chế độ Ghép UGC.",
    add: "Thêm nhân vật",
  },
  logos: {
    emptyTitle: "Chưa có logo nào",
    emptyDescription:
      "Tải logo nền trong suốt, chọn ô trên lưới 6x6 và độ mờ, rồi lưu thành mẫu để chèn vào ảnh.",
    add: "Thêm logo",
  },
  prompts: {
    emptyTitle: "Chưa có prompt mẫu nào",
    emptyDescription:
      "Prompt mẫu quyết định kiểu ảnh: góc chụp, bối cảnh, ánh sáng, người dùng.",
    add: "Thêm prompt mẫu",
  },
  count: (n: number) => `${n} mục`,
  inactive: "Đang tắt",
  isDefault: "Mặc định",
  goStudio: "Mở Tạo ảnh",
  adminOnlyHint: "Chỉ quản trị viên thêm và sửa được mục này.",
} as const
