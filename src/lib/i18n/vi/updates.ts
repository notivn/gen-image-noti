// Chuỗi giao diện tiếng Việt - phiên bản, thẻ "Có bản cập nhật" và trang "Cập nhật" (/settings/updates).
// Theo .agents/references/update-system.md (mẫu Ads-Agent-Simple v0.19.0).
export const updates = {
  metaTitle: "Cập nhật",
  title: "Cập nhật hệ thống",
  description:
    "Xem phiên bản đang chạy, kiểm tra bản mới và cập nhật ngay trên giao diện.",

  /** menu người dùng (mọi người) + mục cho quản trị viên */
  menu: {
    version: (v: string) => `Phiên bản ${v}`,
    newVersion: (v: string) => `Có bản mới ${v}`,
    dotLabel: "Có bản cập nhật mới",
    sidebarLabel: "Phiên bản",
    current: "Hiện tại",
    latest: "Mới nhất",
    /** sidebar "Mới nhất" when no release is known (never checked, check failed or no release yet) */
    notChecked: "Chưa rõ",
    badgeNew: "Có bản mới",
    badgeUpToDate: "Đã cập nhật",
    openDetails: (current: string, latest: string | null) =>
      latest
        ? `Phiên bản hiện tại ${current}, mới nhất ${latest}. Mở trang Cập nhật hệ thống`
        : `Phiên bản hiện tại ${current}. Mở trang Cập nhật hệ thống`,
  },

  /** thẻ "Có bản cập nhật" ở đầu trang (chỉ quản trị viên) */
  banner: {
    title: "Có bản cập nhật",
    body: (latest: string, current: string) =>
      `${latest} đã sẵn sàng (đang dùng ${current}).`,
    later: "Để sau",
    laterLabel: "Ẩn thông báo cho bản này",
    open: "Cập nhật ngay",
    seeAll: "Xem tất cả",
  },

  versionCard: {
    title: "Phiên bản",
    hint: "Bản đang chạy trên máy chủ và bản mới nhất trên GitHub.",
    running: "Đang chạy",
    latest: "Bản mới nhất",
    lastChecked: "Kiểm tra lần cuối",
    neverChecked: "Chưa kiểm tra lần nào",
    latestUnknown: "Chưa rõ (lần kiểm tra bị lỗi)",
    noRelease: "Chưa có bản phát hành",
    published: "Phát hành",
    check: "Kiểm tra ngay",
    checking: "Đang kiểm tra bản mới...",
    devBuild:
      "Bản đang chạy được dựng từ mã nguồn (không phải bản phát hành) nên không so sánh và cập nhật tự động được.",
    upToDate: "Bạn đang dùng bản mới nhất.",
    noReleaseHint: "Kho phát hành chưa có bản nào mới hơn bản đang chạy.",
    noLatest: "Chưa có thông tin bản mới. Bấm Kiểm tra ngay để hỏi GitHub.",
    checkErrorTitle: (at: string) => `Lần kiểm tra gần nhất bị lỗi (${at})`,
  },

  release: {
    title: (v: string) => `Có gì mới trong ${v}`,
    hint: "Ghi chú phát hành từ GitHub.",
    empty: "Bản phát hành này không có ghi chú.",
    viewOnGithub: "Xem trên GitHub",
    newTab: "(mở tab mới)",
  },

  apply: {
    button: "Cập nhật ngay",
    buttonTo: (v: string) => `Cập nhật lên ${v}`,
    updating: "Đang cập nhật...",
    dialogTitle: (v: string) => `Cập nhật lên ${v}?`,
    dialogDescription: (current: string, target: string) =>
      `Từ ${current} lên ${target}. Nhập lại mật khẩu để xác nhận.`,
    points: [
      "Tự sao lưu cơ sở dữ liệu trước khi cập nhật.",
      "Ảnh đang tạo được làm xong trước, ảnh mới tạm chờ vài phút.",
      "Ứng dụng khởi động lại (khoảng 1-2 phút), trang tự tải lại khi xong.",
      "Bản mới lỗi thì tự quay về bản cũ.",
    ],
    submit: "Bắt đầu cập nhật",
    submitting: "Đang gửi yêu cầu...",
    blocked: {
      no_update: "Đang dùng bản mới nhất.",
      dev_build:
        "Bản đang chạy được dựng từ mã nguồn nên không cập nhật bằng nút được.",
      busy: "Đang có một lần cập nhật chạy.",
      updater_offline:
        "Bộ cập nhật chưa kết nối nên chưa cập nhật bằng nút được. Dùng lệnh trong thẻ Bộ cập nhật.",
    },
  },

  progress: {
    title: "Tiến trình cập nhật",
    description: (from: string, to: string) => `Từ ${from} lên ${to}.`,
    pending: "Đang chờ bộ cập nhật nhận yêu cầu...",
    reconnecting:
      "Ứng dụng đang khởi động lại, đang kết nối lại. Không cần làm gì.",
    sessionEnded:
      "Phiên đăng nhập đã hết trong lúc cập nhật. Tải lại trang để xem kết quả.",
    reload: "Tải lại trang",
    succeeded: (v: string) =>
      `Đã cập nhật lên ${v}. Trang sẽ tự tải lại trong giây lát.`,
    failed: "Cập nhật không thành công",
    rolledBack: "Đã quay về bản cũ",
    noMessage: "Không có thông tin thêm.",
    showLog: "Xem nhật ký kỹ thuật",
    hideLog: "Ẩn nhật ký kỹ thuật",
    logLabel: "Nhật ký kỹ thuật của lần cập nhật",
    logEmpty: "Chưa có nhật ký.",
    stepState: {
      done: "Xong",
      current: "Đang chạy",
      todo: "Chờ",
      failed: "Lỗi",
    },
  },

  /** nhãn bước (giống updater scripts/updater-run.ts STEP_LABEL) */
  steps: {
    drain: "Tạm dừng tạo ảnh mới",
    backup: "Sao lưu cơ sở dữ liệu",
    pull: "Tải bản mới",
    migrate: "Cập nhật cơ sở dữ liệu",
    restart: "Khởi động lại ứng dụng",
    healthcheck: "Kiểm tra hoạt động",
    rollback: "Quay về bản cũ",
  },

  status: {
    pending: "Đang chờ",
    running: "Đang chạy",
    succeeded: "Thành công",
    failed: "Thất bại",
    rolled_back: "Đã quay về bản cũ",
  },

  updater: {
    title: "Bộ cập nhật",
    hint: "Dịch vụ trên máy chủ tự cài bản mới.",
    online: "Đang hoạt động",
    offline: "Chưa kết nối",
    onlineHint:
      "Bấm Cập nhật ngay là đủ, bộ cập nhật trên máy chủ làm phần còn lại.",
    offlineHint:
      "Dịch vụ updater trên máy chủ không chạy nên nút Cập nhật ngay chưa dùng được.",
    lastSeen: "Liên lạc lần cuối",
    onlineVersion: (v: string) => `Bản ${v}`,
    manualTitle: "Cập nhật bằng lệnh",
    manualSteps: [
      "SSH vào máy chủ bằng tài khoản có quyền sudo.",
      "Chạy lần lượt các lệnh dưới đây.",
    ],
    manualNothing:
      "Chưa có bản mới để cài. Lệnh xem trạng thái: sudo gen-image update-status",
    enableTitle: "Bật bộ cập nhật",
    enableSteps: [
      "Mở file .env trong thư mục cài đặt (mặc định /opt/gen-image).",
      "Thêm updater vào COMPOSE_PROFILES, ví dụ COMPOSE_PROFILES=updater,gemini-gateway.",
      "Chạy: sudo gen-image restart",
    ],
    note: "Hướng dẫn đầy đủ: docs/cap-nhat.md",
  },

  history: {
    title: "Lịch sử cập nhật",
    description: "10 lần gần nhất.",
    empty: "Chưa có lần cập nhật nào",
    emptyDescription:
      "Khi có bản mới, nút Cập nhật hiện ở đầu trang. Hệ thống tự sao lưu dữ liệu trước khi cập nhật.",
    by: (email: string) => `bởi ${email}`,
    fromTo: (from: string, to: string) => `${from} → ${to}`,
  },

  toast: {
    checkedNew: (v: string) => `Có bản mới ${v}`,
    checkedLatest: "Bạn đang dùng bản mới nhất",
    started: "Đã gửi yêu cầu cập nhật",
  },

  errors: {
    forbidden: "Chỉ quản trị viên được cập nhật hệ thống.",
    invalidTarget: "Phiên bản không hợp lệ.",
    noUpdate: "Không có bản mới hơn bản đang chạy.",
    devBuild:
      "Bản đang chạy được dựng từ mã nguồn, không cập nhật tự động được.",
    targetMismatch:
      "Thông tin bản mới đã thay đổi. Bấm Kiểm tra ngay rồi thử lại.",
    busy: "Đang có một lần cập nhật chạy. Đợi xong rồi thử lại.",
    updaterOffline:
      "Bộ cập nhật chưa kết nối (dịch vụ updater không chạy). Cập nhật bằng lệnh trên máy chủ.",
    checkThrottled: (sec: number) =>
      `Bạn vừa kiểm tra nhiều lần. Thử lại sau ${sec} giây.`,
    checkQueueFailed:
      "Không gửi được yêu cầu kiểm tra (tiến trình nền chưa sẵn sàng). Thử lại sau.",
    checkNotAnswered:
      "Tiến trình nền chưa trả lời. Kết quả sẽ hiện khi kiểm tra xong.",
    checkGeneric: "Không kiểm tra được bản mới. Thử lại sau.",
    staleExpired:
      "Yêu cầu cập nhật không được xử lý trong 10 phút nên đã bị huỷ.",
    statusUnavailable: "Không tải được trạng thái cập nhật.",
  },

  /** lỗi khi hỏi GitHub (worker ghi vào update_state.checkError) */
  github: {
    noRepo:
      "Chưa cấu hình kho phát hành (UPDATE_REPO trong .env), nên chưa kiểm tra được bản mới.",
    badRepo:
      "UPDATE_REPO trong .env không hợp lệ (cần dạng chủ-sở-hữu/tên-kho).",
    noRelease: "Kho phát hành chưa có bản nào.",
    unauthorized:
      "GitHub từ chối token (UPDATE_GITHUB_TOKEN sai hoặc hết hạn).",
    forbidden:
      "GitHub không cho đọc kho phát hành (token thiếu quyền hoặc kho riêng tư).",
    rateLimited: "GitHub đang giới hạn số lần hỏi. Thử lại sau ít phút.",
    rateLimitedAt: (wait: string) =>
      `GitHub đang giới hạn số lần hỏi. Thử lại sau ${wait}.`,
    unavailable: "GitHub đang không trả lời. Thử lại sau.",
    timeout: "Hỏi GitHub quá lâu không có trả lời. Thử lại sau.",
    network: "Máy chủ không kết nối được tới GitHub.",
    badResponse: "GitHub trả về dữ liệu không đọc được.",
  },
} as const
