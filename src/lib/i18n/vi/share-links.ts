// Chuỗi giao diện tiếng Việt - nhóm "share-links": tạo link xem ảnh trong Thư viện, trang Link chia sẻ
// (/library/shares) và trang xem ảnh công khai /s/<mã> (.agents/references/share-links.md).
export const shareLinks = {
  metaTitle: "Link chia sẻ",
  title: "Link chia sẻ",
  description:
    "Các link xem ảnh bạn đã gửi cho người khác. Thu hồi để link ngừng hoạt động ngay.",
  descriptionAdmin:
    "Mọi link xem ảnh cả đội đã gửi cho người khác. Thu hồi để link ngừng hoạt động ngay.",
  pickImage: "Chọn ảnh để chia sẻ",

  modes: {
    account: "Người có tài khoản",
    public: "Công khai",
    password: "Cần mật khẩu",
  },
  modesShort: {
    account: "Tài khoản",
    public: "Công khai",
    password: "Mật khẩu",
  },
  modeHints: {
    account:
      "Chỉ người đã đăng nhập vào hệ thống này mới xem được. Người chưa đăng nhập sẽ được đưa tới trang đăng nhập.",
    public: "Ai có link cũng xem được, không cần đăng nhập.",
    password: "Người xem phải nhập đúng mật khẩu bạn đặt.",
  },

  form: {
    modeLabel: "Ai được xem",
    passwordLabel: "Mật khẩu xem ảnh",
    passwordHint: (min: number) =>
      `Ít nhất ${min} ký tự. Gửi mật khẩu cho người xem bằng kênh khác với link.`,
    passwordKeepHint:
      "Để trống để giữ mật khẩu cũ. Đặt mật khẩu mới sẽ buộc mọi người nhập lại.",
    expiryLabel: "Thời hạn",
    expiryPresets: {
      never: "Không hết hạn",
      h1: "1 giờ",
      h24: "24 giờ",
      d7: "7 ngày",
      custom: "Tuỳ chỉnh",
      keep: "Giữ nguyên",
    },
    amountLabel: "Số lượng",
    unitLabel: "Đơn vị",
    units: { minutes: "phút", hours: "giờ", days: "ngày" },
    expiryBounds: "Thời hạn từ 5 phút đến 365 ngày.",
    expiresAtPreview: (when: string) => `Link hết hạn lúc ${when}.`,
    neverPreview: "Link dùng được tới khi bạn thu hồi.",
    keepPreview: (when: string | null) =>
      when ? `Giữ hạn hiện tại: ${when}.` : "Giữ nguyên: không hết hạn.",
    allowDownload: "Cho tải ảnh về",
    allowDownloadHint: "Trang xem ảnh có nút Tải ảnh.",
    create: "Tạo link",
    creating: "Đang tạo…",
    save: "Lưu thay đổi",
    saving: "Đang lưu…",
    cancel: "Huỷ",
  },

  errors: {
    passwordRequired: "Nhập mật khẩu cho link này.",
    passwordTooShort: (min: number) => `Mật khẩu cần ít nhất ${min} ký tự.`,
    passwordTooLong: (max: number) => `Mật khẩu tối đa ${max} ký tự.`,
    amountInvalid: "Nhập một số nguyên lớn hơn 0.",
    expiryTooShort: "Thời hạn ngắn nhất là 5 phút.",
    expiryTooLong: "Thời hạn dài nhất là 365 ngày.",
    notFound: "Không tìm thấy link này. Có thể link đã bị xoá.",
    itemNotFound: "Không tìm thấy ảnh này. Có thể ảnh đã bị xoá.",
    notManageable:
      "Chỉ người tạo lô hoặc quản trị viên mới chia sẻ được ảnh này.",
    itemNotReady: "Ảnh chưa tạo xong nên chưa chia sẻ được.",
    revoked: "Link đã bị thu hồi, không sửa được. Hãy tạo link mới.",
    tooManyForItem: (max: number) =>
      `Ảnh này đã có ${max} link đang dùng. Thu hồi bớt link cũ rồi tạo lại.`,
    rateLimited: "Bạn tạo link quá nhanh. Đợi vài phút rồi thử lại.",
  },

  toast: {
    created: "Đã tạo link chia sẻ.",
    updated: "Đã lưu link chia sẻ.",
    revoked: "Đã thu hồi link. Link ngừng hoạt động ngay.",
    deleted: "Đã xoá link.",
    copied: "Đã sao chép link",
  },

  dialog: {
    title: (n: number) => `Chia sẻ ảnh ${n}`,
    description:
      "Tạo link để người khác xem ảnh này. Link luôn hiện bản ảnh đang chọn trong Thư viện (kể cả khi bạn chèn logo sau).",
    newLink: "Tạo link mới",
    created: "Link mới",
    createdHint:
      "Sao chép và gửi link này cho người cần xem. Bạn xem lại link ở trang Link chia sẻ.",
    linkLabel: "Link xem ảnh",
    shareNative: "Gửi link",
    open: "Mở link",
    existing: "Link đang có của ảnh này",
    existingEmpty: "Ảnh này chưa có link nào.",
    loading: "Đang tải link…",
    loadFailed: "Không tải được danh sách link.",
    retry: "Thử lại",
    manageAll: "Quản lý tất cả link",
    another: "Tạo thêm link khác",
    editTitle: "Sửa link chia sẻ",
    editDescription:
      "Đổi người được xem, mật khẩu hoặc thời hạn. Link giữ nguyên địa chỉ.",
  },

  status: {
    active: "Đang hoạt động",
    expired: "Hết hạn",
    revoked: "Đã thu hồi",
    unavailable: "Ảnh đã bị xoá",
  },

  filters: {
    label: "Lọc theo trạng thái",
    all: "Tất cả",
    active: "Đang hoạt động",
    expired: "Hết hạn",
    revoked: "Đã thu hồi",
  },

  list: {
    panelTitle: "Danh sách link",
    count: (n: number) => `${n} link`,
    truncated: (n: number) => `Đang hiện ${n} link mới nhất.`,
    thumbAlt: (title: string, n: number) => `Ảnh ${n} của lô ${title}`,
    imageOf: (n: number) => `Ảnh ${n}`,
    by: (name: string) => `Tạo bởi ${name}`,
    createdAt: (when: string) => `Tạo ${when}`,
    expiresAt: (when: string) => `Hết hạn ${when}`,
    expiredAt: (when: string) => `Đã hết hạn ${when}`,
    revokedAt: (when: string) => `Thu hồi ${when}`,
    never: "Không hết hạn",
    views: (n: number) => `${n} lượt xem`,
    lastViewed: (when: string) => `Xem gần nhất ${when}`,
    neverViewed: "Chưa ai xem",
    noUrl:
      "Không xem lại được link (máy chủ chưa cấu hình khoá mã hoá). Tạo link mới nếu cần gửi lại.",
    openBatch: "Mở lô ảnh",
    actions: "Thao tác với link",
    copy: "Sao chép link",
    open: "Mở link",
    edit: "Sửa",
    revoke: "Thu hồi",
    delete: "Xoá",
    columns: {
      image: "Ảnh",
      mode: "Ai được xem",
      expiry: "Thời hạn",
      views: "Lượt xem",
    },
  },

  empty: {
    title: "Chưa có link chia sẻ nào",
    description:
      "Mở một ảnh trong Thư viện, chọn Tạo link chia sẻ để gửi cho người khác xem.",
    filteredTitle: "Không có link nào ở trạng thái này",
    filteredDescription: "Chọn trạng thái khác để xem các link còn lại.",
    showAll: "Xem tất cả link",
  },

  confirm: {
    revokeTitle: "Thu hồi link này?",
    revokeDescription:
      "Link ngừng hoạt động ngay, người đã mở cũng không xem tiếp được. Không mở lại được, bạn có thể tạo link mới.",
    revokeConfirm: "Thu hồi link",
    deleteTitle: "Xoá link này?",
    deleteDescription:
      "Link ngừng hoạt động và biến mất khỏi danh sách. Ảnh trong Thư viện không bị xoá.",
    deleteConfirm: "Xoá link",
  },

  /** tile menu + lightbox of /library/[batchId] */
  item: {
    action: "Tạo link chia sẻ",
    viewer: "Link chia sẻ",
  },

  /** trang công khai /s/<mã> */
  public: {
    metaTitle: "Ảnh được chia sẻ",
    alt: "Ảnh được chia sẻ",
    zoom: "Phóng to ảnh",
    download: "Tải ảnh",
    goneTitle: "Link không còn hiệu lực",
    goneDescription:
      "Link không còn hiệu lực hoặc không tồn tại. Hãy hỏi người gửi một link mới.",
    passwordTitle: "Ảnh cần mật khẩu",
    passwordDescription: "Nhập mật khẩu người gửi link đã cho bạn để xem ảnh.",
    passwordLabel: "Mật khẩu",
    submit: "Xem ảnh",
    submitting: "Đang kiểm tra…",
    wrong: "Mật khẩu không đúng. Kiểm tra lại rồi thử lần nữa.",
    limited: (minutes: number) =>
      `Bạn nhập sai quá nhiều lần. Thử lại sau ${minutes} phút.`,
  },
} as const
