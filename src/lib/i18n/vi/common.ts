// Chuỗi giao diện tiếng Việt - nhóm "common" (dùng chung). Bố cục theo Ads-Agent-Simple (v0.19.0).
export const common = {
  appName: "Gen Image",
  /** GATEWAY_FAKE=1 banner on Tạo ảnh and the batch page */
  fakeMode: {
    title: "Đang chạy chế độ giả lập, chưa tạo ảnh AI thật",
    description:
      "Ứng dụng chưa nối ChatGPT/Gemini thật (GATEWAY_FAKE=1). Ảnh tạo ra là ảnh màu mẫu có in đoạn prompt, chỉ để thử giao diện. Muốn ra ảnh AI thật, nhờ người cài đặt tắt GATEWAY_FAKE và bật gateway.",
  },
  /** search box + label chips above short lists (Kho nhân vật, bộ chọn nhân vật / prompt mẫu) */
  tagFilter: {
    clearSearch: "Xoá ô tìm",
    all: "Tất cả",
    tagsLabel: "Lọc theo nhãn",
    clearTags: "Bỏ lọc nhãn",
    noMatch: "Không có kết quả phù hợp.",
    resetFilters: "Xoá bộ lọc",
    count: (shown: number, total: number) =>
      shown === total ? `${total}` : `${shown}/${total}`,
  },
  appFullName: "Gen Image by noti.vn",
  /** <title> / mô tả mặc định của mọi trang (src/app/layout.tsx) */
  meta: {
    defaultTitle: "Gen Image · noti.vn",
    titleTemplate: "%s · Gen Image",
    description:
      "Tạo ảnh feedback, ảnh UGC cho sản phẩm bằng tài khoản ChatGPT và Gemini",
  },
  save: "Lưu thay đổi",
  cancel: "Huỷ",
  confirm: "Xác nhận",
  delete: "Xoá",
  edit: "Sửa",
  back: "Quay lại",
  next: "Tiếp tục",
  close: "Đóng",
  copy: "Sao chép",
  copied: "Đã sao chép",
  copyFailed: "Không sao chép được. Hãy bôi đen và sao chép thủ công.",
  more: "Thêm",
  search: "Tìm kiếm...",
  loading: "Đang tải...",
  retry: "Thử lại",
  noData: "Chưa có dữ liệu",
  genericError: "Đã có lỗi xảy ra. Vui lòng thử lại.",
  /** request never reached the server / no answer (fetch threw, server action rejected). Use everywhere. */
  networkError: "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.",
  forbidden: "Bạn không có quyền thực hiện thao tác này.",
  statusHintLabel: "Việc cần làm:",

  notFound: {
    metaTitle: "Không tìm thấy trang",
    code: "404",
    title: "Không tìm thấy trang",
    description:
      "Trang bạn mở không tồn tại, đã bị xoá hoặc bạn không có quyền xem. Kiểm tra lại đường dẫn hoặc quay về Tổng quan.",
    home: "Về Tổng quan",
  },

  errorPage: {
    title: "Đã có lỗi xảy ra",
    description:
      "Trang này gặp sự cố khi tải. Bạn có thể thử lại; nếu lỗi lặp lại, hãy báo cho quản trị viên kèm mã lỗi bên dưới.",
    digest: (id: string) => `Mã lỗi: ${id}`,
    retry: "Thử lại",
    home: "Về Tổng quan",
  },

  brand: {
    byline: "by noti.vn",
    logoAlt: "noti.vn",
    markAlt: "Gen Image",
  },

  nav: {
    label: "Điều hướng chính",
    dashboard: "Tổng quan",
    studio: "Tạo ảnh",
    library: "Thư viện",
    shares: "Link chia sẻ",
    assets: "Kho",
    guide: "Hướng dẫn",
    aiAccounts: "Tài khoản AI",
    prompts: "Prompt mẫu",
    imageProcessing: "Xử lý ảnh",
    users: "Người dùng",
    updates: "Cập nhật",
    account: "Tài khoản",
    adminGroup: "Quản trị",
    toggleSidebar: "Thu gọn/mở rộng thanh bên",
    skipToContent: "Bỏ qua điều hướng, tới nội dung chính",
    breadcrumb: "Đường dẫn trang",
    crumbSettings: "Quản trị",
    crumbNew: "Tạo mới",
    crumbDetail: "Chi tiết",
    crumbBatch: "Lô ảnh",
  },

  /** thanh điều hướng cố định ở đáy màn hình điện thoại (< 768px) */
  bottomNav: {
    label: "Điều hướng nhanh",
    dashboard: "Tổng quan",
    studio: "Tạo ảnh",
    library: "Thư viện",
    assets: "Kho",
    menu: "Menu",
    menuTitle: "Menu",
    menuDescription: "Trang quản trị, tài khoản, giao diện và đăng xuất.",
    adminGroup: "Quản trị",
    /** own account page, shown apart from the admin pages */
    ownAccount: "Tài khoản của bạn",
    appearance: "Giao diện",
  },

  user: {
    menu: "Menu tài khoản",
    signOut: "Đăng xuất",
    appearance: "Giao diện",
    roleAdmin: "Quản trị viên",
    roleStaff: "Nhân viên",
  },

  theme: {
    label: "Giao diện",
    light: "Sáng",
    dark: "Tối",
    system: "Hệ thống",
    toggle: "Đổi giao diện sáng/tối",
  },

  transparency: {
    label: "Giảm hiệu ứng trong suốt",
    description: "Dùng nền đặc thay cho hiệu ứng kính mờ để dễ đọc hơn.",
  },

  commandPalette: {
    open: "Mở tìm kiếm nhanh",
    close: "Đóng",
    title: "Tìm nhanh",
    description: "Nhảy tới một trang.",
    placeholder: "Gõ để tìm trang...",
    empty: "Không tìm thấy kết quả.",
    pages: "Trang",
    footerNavigate: "di chuyển",
    footerOpen: "mở",
    footerClose: "đóng",
  },

  table: {
    selectAll: "Chọn tất cả",
    selectRow: "Chọn dòng",
    empty: "Không có dữ liệu phù hợp.",
    loadMore: "Tải thêm",
    loadingMore: "Đang tải thêm...",
    previous: "Trang trước",
    nextPage: "Trang sau",
    selected: (n: number) => `Đã chọn ${n} dòng`,
    clearSelection: "Bỏ chọn",
    sortBy: (col: string) => `Sắp xếp theo ${col}`,
    pageOf: (page: number, total: number) => `Trang ${page}/${total}`,
    rowsTotal: (n: number) => `${n} dòng`,
    bulkActions: "Thao tác hàng loạt",
    columns: "Cột hiển thị",
  },

  pageHeader: {
    back: "Quay lại",
    moreActions: "Thêm",
  },

  confirmDialog: {
    typeToConfirm: (name: string) => `Gõ "${name}" để xác nhận`,
    typeMismatch: "Tên chưa khớp",
    irreversible: "Thao tác này không thể hoàn tác.",
  },

  secret: {
    show: "Hiện",
    hide: "Ẩn",
    showLabel: "Hiện giá trị",
    hideLabel: "Ẩn giá trị",
    savedHint: (hint: string) => `Đang lưu: ${hint} - để trống nếu không đổi`,
  },

  stepper: {
    label: "Tiến trình",
    step: (n: number) => `Bước ${n}`,
    completed: "Đã xong",
    current: "Đang làm",
  },

  saveBar: {
    unsaved: "Có thay đổi chưa lưu",
    discard: "Huỷ",
    save: "Lưu",
    saving: "Đang lưu...",
  },

  status: {
    batch: {
      queued: "Đang chờ",
      running: "Đang tạo",
      done: "Hoàn tất",
      partial: "Xong một phần",
      failed: "Lỗi",
      cancelled: "Đã huỷ",
    },
    item: {
      queued: "Đang chờ",
      generating: "Đang tạo",
      processing: "Đang xử lý",
      done: "Xong",
      failed: "Lỗi",
      cancelled: "Đã huỷ",
    },
    aiAccount: {
      active: "Hoạt động",
      usage_limited: "Hết lượt",
      auth_failed: "Cần đăng nhập lại",
      blocked: "Bị chặn",
      disabled: "Đã tắt",
    },
    unknown: "Không rõ",
  },
} as const
