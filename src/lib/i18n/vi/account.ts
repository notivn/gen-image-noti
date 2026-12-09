// Chuỗi giao diện tiếng Việt - nhóm "account" (trang Tài khoản của tôi).
// Bố cục theo Ads-Agent-Simple (v0.19.0), bỏ Telegram / Zalo / thông báo.
export const account = {
  metaTitle: "Tài khoản",
  title: "Tài khoản",
  description:
    "Hồ sơ, mật khẩu, xác thực 2 bước và các thiết bị đang đăng nhập của bạn.",

  profile: {
    title: "Hồ sơ",
    description: "Tên hiển thị trong Thư viện và nhật ký hoạt động.",
    name: "Họ tên",
    email: "Email",
    emailHint: "Email đăng nhập không đổi được. Liên hệ quản trị viên nếu cần.",
    role: "Vai trò",
    save: "Lưu thay đổi",
    saving: "Đang lưu...",
    savedToast: "Đã lưu hồ sơ",
  },

  password: {
    title: "Đổi mật khẩu",
    description: "Sau khi đổi, các thiết bị khác bị đăng xuất.",
  },

  twoFactor: {
    title: "Xác thực 2 bước",
    description: "Mã 6 số từ ứng dụng xác thực mỗi lần đăng nhập.",
    enabled: "Đã bật",
    disabled: "Chưa bật",
    descriptionOff:
      "Thêm một lớp bảo vệ: ngoài mật khẩu, mỗi lần đăng nhập cần mã 6 số từ ứng dụng xác thực trên điện thoại.",
    descriptionOn:
      "Mỗi lần đăng nhập cần mã 6 số từ ứng dụng xác thực. Có 10 mã dự phòng dùng một lần khi mất điện thoại.",
    optionalNote: "Không bắt buộc, nhưng nên bật để bảo vệ tài khoản.",
    recommendedAdmin:
      "Khuyến nghị bật xác thực 2 bước: quản trị viên quản lý tài khoản AI (ChatGPT, Gemini) và người dùng của hệ thống.",
    requiredAdmin:
      "Cài đặt đang bắt buộc quản trị viên dùng 2FA nên không thể tắt.",
    requiredAll:
      "Cài đặt đang bắt buộc mọi người dùng bật 2FA nên không thể tắt.",
    enable: "Bật xác thực 2 bước",
    regenerate: "Tạo lại mã dự phòng",
    regenerateTitle: "Tạo lại mã dự phòng",
    regenerateDescription:
      "10 mã mới sẽ thay thế toàn bộ mã cũ. Nhập mật khẩu để xác nhận.",
    regenerateSubmit: "Tạo mã mới",
    regenerateDone: "Đã tạo 10 mã dự phòng mới",
    regenerateSaved:
      "Mã cũ đã mất hiệu lực. Mã mới chỉ hiện MỘT lần này - hãy lưu vào trình quản lý mật khẩu hoặc tải file .txt.",
    disable: "Tắt xác thực 2 bước",
    disableTitle: "Tắt xác thực 2 bước?",
    disableDescription:
      "Tài khoản chỉ còn được bảo vệ bằng mật khẩu. Nhập mật khẩu để xác nhận.",
    disableSubmit: "Tắt 2FA",
    disabledToast: "Đã tắt xác thực 2 bước",
    password: "Mật khẩu",
  },

  sessions: {
    title: "Phiên đăng nhập",
    description: "Các thiết bị đang đăng nhập tài khoản của bạn.",
    current: "Thiết bị này",
    revoke: "Đăng xuất",
    revokeLabel: (device: string) => `Đăng xuất phiên trên ${device}`,
    revokeOthers: "Đăng xuất các thiết bị khác",
    revokeOneTitle: "Đăng xuất thiết bị này?",
    revokeOneDescription: (device: string) =>
      `Phiên trên ${device} sẽ phải đăng nhập lại.`,
    revokeOthersTitle: "Đăng xuất mọi thiết bị khác?",
    revokeOthersDescription: "Chỉ giữ lại phiên trên thiết bị bạn đang dùng.",
    revokedToast: "Đã đăng xuất phiên đó",
    revokedOthersToast: "Đã đăng xuất các thiết bị khác",
    empty: "Không có thiết bị nào khác đang đăng nhập.",
    showMore: (n: number) => `Hiện thêm ${n} phiên`,
    showLess: "Thu gọn",
    othersCount: (n: number) => `${n} thiết bị khác đang đăng nhập.`,
    lastActive: (when: string) => `Hoạt động ${when}`,
    signedInAt: (when: string) => `Đăng nhập ${when}`,
    unknownIp: "Không rõ IP",
  },

  activity: {
    title: "Hoạt động của tôi",
    description: "20 thao tác gần nhất của bạn trong hệ thống.",
    empty: "Chưa có hoạt động nào.",
    failure: "Thất bại",
    unknownAction: "Thao tác khác",
    /** nhãn theo activity_log.action (danh sách đầy đủ: src/server/db/enums.ts ACTIVITY_ACTIONS) */
    actions: {
      "auth.login.success": "Đăng nhập",
      "auth.login.failure": "Đăng nhập không thành công",
      "auth.logout": "Đăng xuất",
      "auth.password.change": "Đổi mật khẩu",
      "auth.2fa.enable": "Bật xác thực 2 bước",
      "auth.2fa.disable": "Tắt xác thực 2 bước",
      "auth.2fa.backup_codes.regenerate": "Tạo lại mã dự phòng",
      "setup.first_admin": "Tạo quản trị viên đầu tiên",
      "user.create": "Thêm người dùng",
      "user.update": "Sửa hồ sơ",
      "user.role.change": "Đổi vai trò người dùng",
      "user.ban": "Khoá tài khoản người dùng",
      "user.unban": "Mở khoá tài khoản người dùng",
      "user.delete": "Xoá người dùng",
      "user.password.reset": "Đặt lại mật khẩu người dùng",
      "user.2fa.reset": "Đặt lại 2FA người dùng",
      "user.sessions.revoke": "Đăng xuất phiên đăng nhập",
      "settings.update": "Đổi cài đặt",
      "ai_account.create": "Thêm tài khoản AI",
      "ai_account.update": "Sửa tài khoản AI",
      "ai_account.delete": "Xoá tài khoản AI",
      "ai_account.reconnect": "Kết nối lại tài khoản AI",
      "batch.create": "Tạo lô ảnh",
      "batch.cancel": "Huỷ lô ảnh",
      "batch.delete": "Xoá lô ảnh",
      "item.retry": "Tạo lại ảnh",
      "item.delete": "Xoá ảnh",
      "output.logo.apply": "Chèn logo",
      "output.logo.remove": "Bỏ logo",
      "asset.delete": "Xoá ảnh trong Kho",
      "character.create": "Thêm nhân vật",
      "character.update": "Sửa nhân vật",
      "character.delete": "Xoá nhân vật",
      "logo_preset.create": "Thêm logo",
      "logo_preset.update": "Sửa logo",
      "logo_preset.delete": "Xoá logo",
      "prompt_template.create": "Thêm prompt mẫu",
      "prompt_template.update": "Sửa prompt mẫu",
      "prompt_template.restore": "Khôi phục prompt mẫu",
      "prompt_template.delete": "Xoá prompt mẫu",
      "system.update_requested": "Yêu cầu cập nhật phiên bản",
      "system.update_check": "Kiểm tra phiên bản mới",
    } as Record<string, string>,
  },

  device: {
    unknown: "Thiết bị không rõ",
    on: (browser: string, os: string) => `${browser} trên ${os}`,
  },
} as const
