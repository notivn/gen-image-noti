// Chuỗi giao diện tiếng Việt - nhóm Quản trị (/settings/*): Tài khoản AI, Xử lý ảnh.
export const settings = {
  aiAccounts: {
    metaTitle: "Tài khoản AI",
    title: "Tài khoản AI",
    description:
      "Tài khoản ChatGPT và Gemini dùng để tạo ảnh. Mỗi ảnh tạo trong một chat tạm thời.",
    add: "Thêm tài khoản AI",
    listLabel: "Danh sách tài khoản AI",
    emptyTitle: "Chưa có tài khoản AI nào",
    emptyDescription:
      "Thêm ít nhất 1 tài khoản ChatGPT hoặc Gemini. Token và cookie chỉ lưu trong dịch vụ gateway, không lưu trong ứng dụng.",
    imagesToday: (n: number) => `${n} ảnh hôm nay`,
    providers: { chatgpt: "ChatGPT", gemini: "Gemini" },
    disabled: "Đang tắt",
  },
  imageProcessing: {
    metaTitle: "Xử lý ảnh",
    title: "Xử lý ảnh",
    description:
      "Cách hệ thống xử lý ảnh sau khi AI tạo xong: gỡ watermark hiển thị, xoá metadata AI, ghi EXIF điện thoại, xuất JPG.",
    output: {
      title: "Ảnh xuất ra",
      description: "Chất lượng file .jpg và bản gốc không nén.",
      jpgQuality: "Chất lượng JPG",
      jpgQualityHint: "60-100. Mặc định 95: đẹp, dung lượng vừa phải.",
      keepMaster: "Giữ bản gốc PNG",
      keepMasterHint:
        "Cần để chèn hoặc gỡ logo mà không nén ảnh thêm lần nữa. Tốn thêm dung lượng ổ đĩa.",
    },
    cleanup: {
      title: "Làm sạch ảnh",
      description:
        "Gỡ watermark Gemini nhìn thấy được và ghi metadata giống ảnh chụp bằng điện thoại.",
      watermarkRemoval: "Gỡ watermark Gemini hiển thị",
      watermarkRemovalHint: "Chỉ gỡ logo ngôi sao nhìn thấy ở góc ảnh.",
      synthidRemoval: "Gỡ watermark vô hình (SynthID)",
      synthidRemovalHint:
        "Vẽ lại ảnh bằng mô hình AI (diffusion) để gỡ dấu vô hình. Cần raiw-gateway và GPU NVIDIA. Có thể làm đổi chi tiết nhỏ (mặt, chữ).",
      /** GPU check of the raiw-gateway: the switch can only be turned on when the server has a GPU */
      synthidGpu: {
        ready: (name: string | null, memoryMb: number | null) =>
          `Máy chủ có GPU${name ? `: ${name}` : ""}${
            memoryMb ? ` (${Math.round(memoryMb / 1024)} GB)` : ""
          }.`,
        no_gpu:
          "Máy chủ không có GPU NVIDIA nên chưa bật được. raiw-gateway đang chạy nhưng không thấy GPU.",
        unreachable:
          "Chưa kết nối được raiw-gateway nên chưa bật được. Máy chủ cần GPU NVIDIA và bật dịch vụ raiw-gateway.",
        keptOn:
          "Tính năng đang bật nhưng hiện không dùng được GPU: ảnh sẽ giữ nguyên, không gỡ SynthID.",
        blocked: "Không bật được: máy chủ chưa có GPU NVIDIA dùng được.",
      },
      exifDaysBack: "Ngày chụp ngẫu nhiên trong",
      exifDaysBackHint: "Số ngày lùi về trước (1-365).",
      days: "ngày",
    },
    devices: {
      title: "Điện thoại ghi vào EXIF",
      description:
        "Mỗi lô ảnh lấy ngẫu nhiên 1 điện thoại trong danh sách bật, ghi hãng, đời máy, ống kính và thông số chụp khớp với máy đó.",
      all: "Tất cả điện thoại",
      allHint:
        "Bật để dùng mọi máy có sẵn, kể cả máy được thêm ở bản cập nhật sau.",
      groupLabel: (brand: string) => `Điện thoại ${brand}`,
      selected: (n: number, total: number) => `Đã chọn ${n}/${total} máy`,
      selectBrand: (brand: string) => `Chọn tất cả ${brand}`,
      clearBrand: (brand: string) => `Bỏ chọn ${brand}`,
      noneSelected: "Chọn ít nhất 1 điện thoại hoặc bật Tất cả điện thoại.",
      noGps: "Không ghi vị trí GPS vào ảnh.",
      brands: {
        Apple: "iPhone",
        samsung: "Samsung",
        Google: "Google Pixel",
      } as Record<string, string>,
    },
    limits: {
      title: "Giới hạn",
      description: "Kích thước ảnh gửi lên AI và thời gian giữ ảnh.",
      maxUploadEdge: "Cạnh dài tối đa gửi lên AI",
      maxUploadEdgeHint:
        "1024-8192 px. Ảnh lớn hơn được thu nhỏ trước khi gửi.",
      px: "px",
      retention: "Tự xoá ảnh đã tạo",
      retentionHint: "Để trống để giữ mãi. Ảnh quá số ngày này sẽ bị xoá.",
      retentionPlaceholder: "Giữ mãi",
    },
    honesty:
      "Ảnh đã xử lý vẫn có thể bị công cụ phát hiện ảnh AI nhận ra. Hệ thống không cam kết ảnh không còn dấu vết AI.",
    save: "Lưu cài đặt",
    saving: "Đang lưu...",
    saved: "Đã lưu cài đặt xử lý ảnh",
    invalid: "Giá trị chưa hợp lệ. Bạn kiểm tra lại các ô được đánh dấu.",
    discard: "Huỷ thay đổi",
    noChanges: "Chưa có thay đổi",
    /** right column: what the next batches will get (values as edited, changed rows marked) */
    summary: {
      label: "Tóm tắt cài đặt xử lý ảnh",
      title: "Tóm tắt",
      hint: "Áp dụng cho các lô tạo sau khi lưu.",
      changed: "Đã đổi",
      changedCount: (n: number) => `${n} mục đã đổi, chưa lưu`,
      jpg: "Chất lượng JPG",
      master: "Bản gốc PNG",
      watermark: "Watermark Gemini",
      synthid: "SynthID",
      devices: "Điện thoại EXIF",
      days: "Ngày chụp",
      maxEdge: "Cạnh dài gửi AI",
      retention: "Tự xoá ảnh",
      keep: "Giữ",
      drop: "Không giữ",
      remove: "Gỡ",
      off: "Tắt",
      allDevices: (n: number) => `Tất cả (${n} máy)`,
      someDevices: (n: number, total: number) => `${n}/${total} máy`,
      daysBack: (n: string) => `Trong ${n} ngày`,
      px: (n: string) => `${n} px`,
      forever: "Giữ mãi",
      after: (n: string) => `Sau ${n} ngày`,
    },
    /** messages of src/lib/schemas/settings.ts */
    validation: {
      intRange: (min: number, max: number) =>
        `Nhập số nguyên từ ${min} đến ${max}.`,
      phoneDevicesMin: "Chọn ít nhất 1 điện thoại hoặc bật Tất cả.",
    },
  },
} as const
