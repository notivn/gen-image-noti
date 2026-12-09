// Chuỗi giao diện tiếng Việt - phiên bản và trang "Cập nhật" (/settings/updates).
export const updates = {
  metaTitle: "Cập nhật",
  title: "Cập nhật hệ thống",
  description:
    "Xem phiên bản đang chạy, kiểm tra bản mới trên GitHub và cập nhật ngay trên giao diện.",

  /** menu người dùng (mọi người) + mục cho quản trị viên */
  menu: {
    version: (v: string) => `Phiên bản ${v}`,
    newVersion: (v: string) => `Có bản mới ${v}`,
    dotLabel: "Có bản cập nhật mới",
    sidebarLabel: "Phiên bản",
    current: "Hiện tại",
    latest: "Mới nhất",
    notChecked: "Chưa kiểm tra",
    badgeNew: "Có bản mới",
    badgeUpToDate: "Đã cập nhật",
    openDetails: (current: string, latest: string | null) =>
      latest
        ? `Phiên bản hiện tại ${current}, mới nhất ${latest}. Mở trang Cập nhật hệ thống`
        : `Phiên bản hiện tại ${current}. Mở trang Cập nhật hệ thống`,
  },

  versionCard: {
    title: "Phiên bản",
    running: "Đang chạy",
    latest: "Bản mới nhất",
    lastChecked: "Kiểm tra lần cuối",
    neverChecked: "Chưa kiểm tra lần nào",
    check: "Kiểm tra bản mới",
    checkPending: "Tính năng kiểm tra bản mới sẽ có ở bản sau.",
  },

  empty: {
    title: "Chưa có lần cập nhật nào",
    description:
      "Khi có bản mới, bấm Kiểm tra bản mới rồi Cập nhật. Hệ thống tự sao lưu dữ liệu trước khi cập nhật.",
  },
} as const
