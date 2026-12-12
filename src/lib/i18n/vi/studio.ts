// Chuỗi giao diện tiếng Việt - trang Tạo ảnh (/studio), tải ảnh lên (/api/uploads), bút tô đồ vật và các thông báo
// trạng thái/lỗi mà worker ghi vào generation_items.error_message (hiện ở Thư viện).
export const studio = {
  metaTitle: "Tạo ảnh",
  title: "Tạo ảnh",
  description:
    "Tạo ảnh feedback từ 1 ảnh gốc, hoặc ghép ảnh đồ vật với nhân vật thành ảnh UGC.",
  modes: {
    label: "Chế độ tạo ảnh",
    feedback: "Feedback từ ảnh gốc",
    compose: "Ghép UGC",
    switching: "Đang chuyển chế độ…",
  },
  placeholder: {
    feedbackTitle: "Chọn ảnh gốc để bắt đầu",
    feedbackDescription:
      "Tải lên 1 ảnh sản phẩm, chọn prompt mẫu và số lượng (1-20 ảnh).",
    composeTitle: "Chọn ảnh đồ vật để bắt đầu",
    composeDescription:
      "Tải ảnh đồ vật, tô vùng đồ vật, chọn nhân vật rồi mô tả ảnh muốn tạo.",
    upload: "Chọn ảnh",
    soon: "Biểu mẫu tạo ảnh đang được xây dựng.",
  },

  /** khối trong biểu mẫu */
  sections: {
    source: "Ảnh gốc",
    sourceHint:
      "1 ảnh sản phẩm hoặc ảnh khách gửi. Ảnh được xoá metadata khi tải lên.",
    product: "Ảnh đồ vật",
    productHint:
      "Ảnh rõ sản phẩm. Tô vùng đồ vật để AI giữ đúng hình dáng, màu, logo.",
    character: "Nhân vật",
    characterHint: "Chọn người sẽ xuất hiện trong ảnh.",
    background: "Ảnh nền",
    backgroundHint:
      "Không bắt buộc. Chọn bối cảnh cố định để đặt sản phẩm (và nhân vật) vào đúng không gian đó.",
    scene: "Mô tả ảnh tạo ra",
    sceneHint: "Ảnh tạo ra sẽ như thế nào: đang làm gì, ở đâu.",
    template: "Prompt mẫu",
    templateHint: "Mỗi ảnh trong lô dùng một biến thể khác nhau của mẫu.",
    templateOptional: "Không bắt buộc ở chế độ Ghép UGC.",
    note: "Ghi chú thêm",
    noteHint: "Ví dụ: người dùng là nữ 25-30 tuổi, bối cảnh văn phòng.",
    count: "Số lượng ảnh",
    output: "Xuất ảnh",
    outputHint: "Số lượng, khung ảnh và tuỳ chọn khi tạo.",
    describe: "Mô tả",
    advanced: "Tùy chọn nâng cao",
    advancedSummary: (provider: string, logo: string) =>
      `${provider} · ${logo}`,
    aspect: "Tỉ lệ khung",
    provider: "Nhà cung cấp",
    logo: "Logo",
    logoHint: "Logo chèn theo vị trí và độ mờ của mẫu logo.",
    metadata: "Metadata",
    metadataHint:
      "Ảnh tạo ra sẽ được gỡ watermark hiển thị và metadata AI, rồi ghi thông tin máy chụp ngẫu nhiên.",
  },

  steps: {
    product: "Đồ vật",
    character: "Nhân vật",
    scene: "Mô tả",
  },

  upload: {
    drop: "Kéo ảnh vào đây hoặc",
    choose: "Chọn ảnh",
    camera: "Chụp ảnh",
    formats: "JPG, PNG, WebP. Tối đa 15 MB.",
    uploading: (pct: number) => `Đang tải lên ${pct}%…`,
    preparing: "Đang chuẩn bị ảnh…",
    change: "Đổi ảnh",
    remove: "Bỏ ảnh",
    leaveWarning: "Ảnh đang tải lên. Rời trang sẽ huỷ việc tải.",
    cancel: "Huỷ tải lên",
    canceled: "Đã huỷ tải ảnh lên.",
    timeout: "Tải ảnh lên quá lâu. Kiểm tra mạng rồi thử lại.",
    previewAlt: (label: string) => `Ảnh đã tải lên - ${label}`,
    canvasTitle: (label: string) => `Tải ${label.toLowerCase()} lên`,
    failed: "Không tải được ảnh lên. Kiểm tra mạng rồi thử lại.",
    errors: {
      unsupported_format:
        "Định dạng ảnh không được hỗ trợ. Hãy dùng JPG, PNG hoặc WebP.",
      too_large: "Ảnh quá lớn. Giới hạn 15 MB mỗi ảnh.",
      heic_unsupported:
        'Máy chủ chưa đọc được ảnh HEIC của iPhone. Vào Cài đặt > Camera > Định dạng, chọn "Tương thích nhất", hoặc chụp màn hình ảnh rồi tải lại.',
      invalid_image: "Ảnh bị hỏng hoặc không đọc được. Hãy chọn ảnh khác.",
      no_file: "Chưa chọn ảnh nào.",
      bad_kind: "Loại ảnh không hợp lệ.",
      bad_mask: "Vùng tô không khớp với ảnh. Hãy tô lại.",
      unauthorized: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
      generic: "Không lưu được ảnh. Vui lòng thử lại.",
      too_many: "Bạn tải ảnh quá nhanh. Đợi vài phút rồi thử lại.",
    },
  },

  /** "Ghép UGC" với nhiều sản phẩm (áo, quần, túi, giày...) */
  products: {
    heading: "Sản phẩm trong ảnh",
    count: (n: number, max: number) => `${n}/${max}`,
    add: "Thêm sản phẩm",
    addShort: "Thêm",
    addDisabled: "Tải ảnh cho sản phẩm đang chọn trước khi thêm sản phẩm khác.",
    tileAria: (n: number, label: string, hasPhoto: boolean, painted: boolean) =>
      [
        `Sản phẩm ${n}`,
        label.trim() || null,
        !hasPhoto ? "chưa có ảnh" : painted ? "đã tô" : "chưa tô",
      ]
        .filter(Boolean)
        .join(", "),
    multiHint:
      "Thêm áo, quần, túi, giày... (tối đa 6). Mỗi ảnh phải tô đúng món đồ cần ghép.",
    maskRequired:
      "Chưa tô vùng. Khi có từ 2 sản phẩm, mỗi ảnh phải tô đúng món đồ cần ghép.",
    label: "Tên sản phẩm (không bắt buộc)",
    labelPlaceholder: "Ví dụ: áo sơ mi trắng",
    labelHint: "Giúp AI biết đây là món gì và mặc / đặt đúng chỗ.",
    removed: (n: number) => `Đã bỏ sản phẩm ${n}.`,
  },

  mask: {
    open: "Tô đồ vật",
    edit: "Sửa vùng tô",
    title: "Tô vùng đồ vật",
    description:
      "Tô lên đồ vật để AI nhận đúng vật. Dùng 2 ngón để phóng to, di chuyển.",
    hint: "Tô đồ vật giúp AI hiểu đúng sản phẩm.",
    droppedOnPhotoChange:
      "Bạn vừa đổi ảnh nên vùng tô cũ đã được bỏ. Bấm Tô đồ vật để tô lại.",
    painted: "Đã tô đồ vật",
    tools: "Công cụ tô",
    brush: "Bút",
    eraser: "Tẩy",
    pan: "Di chuyển",
    /** desktop keyboard / mouse shortcuts, shown in a small line under the tools */
    shortcutsLabel: "Phím tắt",
    shortcuts: [
      { keys: ["Space"], hold: true, label: "di chuyển" },
      { keys: ["Lăn chuột"], hold: false, label: "phóng to, thu nhỏ" },
      { keys: ["Shift", "Lăn chuột"], hold: false, label: "đổi cỡ bút" },
      { keys: ["Alt"], hold: true, label: "tẩy" },
    ],
    holdKey: "Giữ",
    size: "Cỡ bút",
    sizes: { s: "Nhỏ", m: "Vừa", l: "Lớn" },
    undo: "Hoàn tác",
    redo: "Làm lại",
    undoShortcut: "Hoàn tác (Ctrl+Z)",
    redoShortcut: "Làm lại (Ctrl+Shift+Z)",
    clear: "Xoá hết",
    zoomIn: "Phóng to",
    zoomOut: "Thu nhỏ",
    fit: "Vừa khung",
    done: "Xong",
    cancel: "Huỷ",
    empty:
      "Bạn chưa tô gì. Vẫn có thể tiếp tục, nhưng AI có thể nhận nhầm vật.",
    saving: "Đang lưu vùng tô…",
    canvasLabel: "Vùng vẽ: kéo để tô lên đồ vật",
    remove: "Bỏ vùng tô",
    discardTitle: "Bỏ các nét vừa tô?",
    discardDescription:
      "Những gì bạn tô trong lần này sẽ mất. Vùng tô đã lưu trước đó vẫn giữ nguyên.",
    discardConfirm: "Bỏ nét tô",
    keepPainting: "Tiếp tục tô",
  },

  templates: {
    none: "Không dùng mẫu",
    searchPlaceholder: "Tìm prompt mẫu: nữ, mỹ phẩm, mặc thử...",
    searchLabel: "Tìm prompt mẫu",
    showMore: (n: number) => `Hiện thêm ${n} mẫu`,
    showLess: "Thu gọn",
    viewPrompt: "Xem prompt",
    inactive: "Đang tắt",
    variations: (n: number) => `${n} biến thể`,
    defaultCount: (n: number) => `Mặc định ${n} ảnh`,
    emptyTitle: "Chưa có prompt mẫu",
    emptyDescription: "Prompt mẫu giúp mỗi ảnh trong lô khác nhau.",
    emptyAdminAction: "Tạo prompt mẫu",
    emptyStaff: "Nhờ quản trị viên thêm prompt mẫu trong Kho.",
    promptDialogTitle: (name: string) => `Prompt: ${name}`,
    promptVariationsTitle: "Các biến thể",
    promptVariationsHint:
      "Mỗi ảnh trong lô dùng 1 biến thể khác nhau (viết bằng tiếng Anh cho AI).",
    promptNoVariations: "Mẫu này chưa có biến thể: mọi ảnh dùng cùng prompt.",
    promptFull: "Xem prompt đầy đủ (tiếng Anh)",
    previewAlt: (name: string) => `Ảnh minh họa mẫu ${name}`,
    required: "Chọn 1 prompt mẫu.",
    star: (name: string) => `Gắn sao ${name}`,
    unstar: (name: string) => `Bỏ sao ${name}`,
    starHint: "Gắn sao để mẫu luôn hiện đầu tiên",
    starredGroup: "Đã gắn sao",
    allGroup: "Tất cả mẫu",
    starMissing: "Prompt mẫu không còn. Tải lại trang.",
    starFailed: "Chưa lưu được dấu sao. Thử lại.",
    dialogDescription:
      "Mẫu gắn sao hiện đầu tiên. Bấm vào 1 mẫu để chọn và đóng bảng.",
  },

  /** các ô "Thành phần" (prompt mẫu, nhân vật, ảnh nền): bấm để mở bảng chọn */
  slots: {
    title: "Thành phần",
    hint: "Bấm vào từng ô để chọn hoặc đổi.",
    required: "Bắt buộc",
    optional: "Không bắt buộc",
    notChosen: "Chưa chọn",
    templateNone: "Không dùng mẫu",
    backgroundNone: "AI tự chọn bối cảnh",
    clear: (label: string) => `Bỏ chọn ${label.toLowerCase()}`,
    open: (label: string) => `Chọn ${label.toLowerCase()}`,
    done: "Xong",
    waitUpload: "Đang tải ảnh lên…",
    characterDescription:
      "Chọn nhân vật trong Kho, hoặc tải ảnh một người lên chỉ cho lần này.",
    backgroundDescription:
      "Chọn bối cảnh cố định trong Kho, tải ảnh nền mới, hoặc để AI tự chọn.",
  },

  characters: {
    poses: (n: number) => `${n} dáng`,
    searchPlaceholder: "Tìm nhân vật theo tên, nhãn...",
    searchLabel: "Tìm nhân vật",
    showMore: (n: number) => `Hiện thêm ${n} nhân vật`,
    showLess: "Thu gọn",
    pick: "Chọn từ Kho",
    upload: "Tải nhân vật mới",
    saveToLibrary: "Lưu vào Kho nhân vật",
    saveToLibraryHint: "Bật để dùng lại nhân vật này lần sau.",
    newName: "Tên nhân vật",
    newNamePlaceholder: "Ví dụ: Chị Lan văn phòng",
    oneOff: "Nhân vật tải lên",
    emptyTitle: "Kho chưa có nhân vật",
    emptyDescription:
      "Tải ảnh một người lên ngay tại đây, hoặc thêm vào Kho để dùng lại.",
    openLibrary: "Mở Kho nhân vật",
    selected: (name: string) => `Đã chọn ${name}`,
    alt: (name: string) => `Nhân vật ${name}`,
    required: "Chọn hoặc tải lên 1 nhân vật.",
  },

  backgrounds: {
    poses: (n: number) => `${n} góc`,
    searchPlaceholder: "Tìm ảnh nền theo tên, nhãn...",
    searchLabel: "Tìm ảnh nền",
    showMore: (n: number) => `Hiện thêm ${n} ảnh nền`,
    showLess: "Thu gọn",
    pick: "Chọn từ Kho",
    upload: "Tải ảnh nền mới",
    none: "Không dùng ảnh nền",
    noneHint: "AI tự chọn bối cảnh",
    saveToLibrary: "Lưu vào Kho ảnh nền",
    saveToLibraryHint: "Bật để dùng lại ảnh nền này lần sau.",
    newName: "Tên ảnh nền",
    newNamePlaceholder: "Ví dụ: Phòng khách sáng",
    oneOff: "Ảnh nền tải lên",
    emptyTitle: "Kho chưa có ảnh nền",
    emptyDescription:
      "Tải ảnh bối cảnh lên ngay tại đây, hoặc thêm vào Kho để dùng lại.",
    openLibrary: "Mở Kho ảnh nền",
    selected: (name: string) => `Đã chọn ${name}`,
    alt: (name: string) => `Ảnh nền ${name}`,
    required: "Chọn hoặc tải lên 1 ảnh nền.",
  },

  sceneChips: [
    "đang cầm trên tay",
    "đang dùng sản phẩm",
    "đang mở hộp",
    "selfie trước gương",
    "ngoài trời, nắng nhẹ",
    "trên bàn làm việc",
  ],

  /** gợi ý nhanh cho "Ghi chú thêm" (chế độ Feedback) */
  noteChips: [
    "nữ 25-30 tuổi",
    "nam 30-40 tuổi",
    "đang dùng ở nhà",
    "bối cảnh văn phòng",
    "ánh sáng tự nhiên",
    "chụp bằng điện thoại",
  ],

  count: {
    decrease: "Bớt 1 ảnh",
    increase: "Thêm 1 ảnh",
    value: (n: number) => `${n} ảnh`,
    quick: "Chọn nhanh",
    input: "Số lượng ảnh (1-20)",
  },

  aspects: {
    "1:1": "1:1 Vuông",
    "4:5": "4:5 Dọc",
    "3:4": "3:4 Dọc",
    "9:16": "9:16 Story",
    "16:9": "16:9 Ngang",
  } as Record<string, string>,

  providers: {
    auto: "Tự động",
    random: "Ngẫu nhiên",
    chatgpt: "ChatGPT",
    gemini: "Gemini",
    autoHint: "Luân phiên giữa các tài khoản đang rảnh.",
    randomHint:
      "Mỗi ảnh chạy trên một kết nối chọn ngẫu nhiên, mỗi kết nối chỉ tạo 1 ảnh một lúc nên các ảnh chạy song song.",
  } as Record<string, string>,

  logo: {
    none: "Không chèn logo",
    default: "Mặc định",
    alt: (name: string) => `Logo ${name}`,
    manage: "Quản lý logo",
  },

  accounts: {
    noneTitle: "Chưa có tài khoản AI",
    noneAdmin: "Thêm tài khoản ChatGPT hoặc Gemini để bắt đầu tạo ảnh.",
    noneAdminAction: "Thêm tài khoản AI",
    noneStaff:
      "Hệ thống chưa có tài khoản AI nào dùng được. Nhờ quản trị viên thêm hoặc kết nối lại tài khoản.",
    noneProvider: (provider: string) =>
      `Chưa có tài khoản ${provider} khả dụng. Ảnh sẽ chờ tới khi có tài khoản.`,
  },

  summary: {
    title: "Tóm tắt",
    line: (count: number, aspect: string, provider: string) =>
      `${count} ảnh · ${aspect} · ${provider}`,
    estimate: (min: number, max: number) => `Khoảng ${min}-${max} phút`,
    estimateAccounts: (n: number) => `· ${n} tài khoản AI`,
    previewEmpty: "Ảnh bạn chọn sẽ hiện ở đây.",
    willSend: "AI sẽ nhận",
    honesty:
      "Ảnh tạo ra sẽ được gỡ watermark hiển thị và metadata AI. Watermark vô hình (SynthID) vẫn còn.",
    honestySynthid:
      "Ảnh tạo ra sẽ được gỡ watermark hiển thị, metadata AI và xử lý watermark vô hình (SynthID). Không cam kết công cụ phát hiện ảnh AI không nhận ra.",
  },

  submit: (n: number) => `Tạo ${n} ảnh`,
  submitting: "Đang tạo lô…",
  submitted: (n: number) => `Đã xếp ${n} ảnh vào hàng đợi.`,
  draftRestored: "Đã khôi phục biểu mẫu đang làm dở.",
  draftReset: "Bắt đầu lại",
  dismiss: "Đóng thông báo",

  /** "Tạo lại với cài đặt này" (/studio?from=<batchId>) */
  prefill: {
    loaded: "Đã điền sẵn cài đặt của lô cũ. Kiểm tra lại rồi bấm Tạo.",
    notFound:
      "Không mở được lô ảnh cũ (đã xoá hoặc bạn không có quyền xem). Biểu mẫu để trống.",
    photoMissing:
      "Ảnh của lô cũ không còn hoặc bạn không dùng lại được. Hãy tải ảnh lên lại.",
    maskMissing: "Vùng tô của lô cũ không còn. Hãy tô lại đồ vật nếu cần.",
    characterMissing:
      "Nhân vật của lô cũ không còn hoặc bạn không dùng lại được. Hãy chọn nhân vật khác.",
    templateMissing:
      "Prompt mẫu của lô cũ không còn hoặc đã tắt. Hãy chọn mẫu khác.",
    logoMissing: "Mẫu logo của lô cũ không còn. Đã chọn Không chèn logo.",
    backgroundMissing:
      "Ảnh nền của lô cũ không còn hoặc bạn không dùng lại được. Đã chọn Không dùng ảnh nền.",
  },

  /** kiểm tra phía server (createBatchAction) */
  validation: {
    invalid: "Thông tin chưa hợp lệ. Kiểm tra các ô được đánh dấu.",
    sourceRequired: "Tải lên 1 ảnh gốc.",
    productRequired: "Tải lên ảnh đồ vật.",
    productMaskRequired: (n: number) =>
      `Sản phẩm ${n} chưa tô vùng. Khi có từ 2 sản phẩm, mỗi ảnh phải tô đúng món đồ cần ghép.`,
    productsTooMany: "Tối đa 6 sản phẩm mỗi lô.",
    productLabelTooLong: "Tên sản phẩm tối đa 60 ký tự.",
    characterRequired: "Chọn hoặc tải lên 1 nhân vật.",
    sceneRequired: "Nhập mô tả ảnh, ví dụ: đang cầm trên tay.",
    templateRequired: "Chọn 1 prompt mẫu.",
    count: "Số lượng từ 1 đến 20 ảnh.",
    tooManyBatches: (minutes: number) =>
      `Bạn đã tạo nhiều lô trong thời gian ngắn. Thử lại sau khoảng ${minutes} phút.`,
    textTooLong: "Tối đa 1000 ký tự.",
    characterNameTooLong: "Tên nhân vật tối đa 80 ký tự.",
    backgroundNameTooLong: "Tên ảnh nền tối đa 80 ký tự.",
    assetMissing: "Ảnh đã tải lên không còn. Hãy tải lại ảnh.",
    templateMissing: "Prompt mẫu không còn hoặc đã tắt. Chọn mẫu khác.",
    templateMode: "Prompt mẫu này dành cho chế độ khác.",
    characterMissing: "Nhân vật không còn trong Kho. Chọn nhân vật khác.",
    backgroundMissing: "Ảnh nền không còn trong Kho. Chọn ảnh nền khác.",
    logoMissing: "Mẫu logo không còn. Chọn mẫu khác hoặc không chèn logo.",
    enqueueFailed:
      "Đã tạo lô nhưng chưa xếp được việc vào hàng đợi. Mở lô và bấm Thử lại.",
    failed: "Không tạo được lô ảnh. Vui lòng thử lại.",
  },

  /** worker -> generation_items.error_message (an toàn để hiện, không lộ bí mật) */
  worker: {
    waitingAccount: "Đang chờ tài khoản AI rảnh.",
    waitingNoAccount:
      "Chưa có tài khoản AI khả dụng. Ảnh sẽ tự chạy khi có tài khoản.",
    waitingGateway: "Máy chủ tạo ảnh chưa sẵn sàng. Ảnh sẽ tự thử lại.",
    waitingTooLong:
      "Chờ tài khoản AI quá lâu. Bấm Thử lại khi đã có tài khoản rảnh.",
    noImage: "AI không trả về ảnh. Thử lại hoặc đổi mô tả.",
    contentPolicy:
      "AI từ chối yêu cầu này vì chính sách nội dung. Hãy đổi mô tả hoặc ảnh.",
    badRequest:
      "Yêu cầu không hợp lệ với AI. Kiểm tra ảnh và mô tả rồi thử lại.",
    transient: "AI đang bận hoặc phản hồi quá lâu. Đã thử lại nhưng chưa được.",
    tooManyAttempts: "Đã thử nhiều lần mà chưa tạo được ảnh. Bấm Thử lại sau.",
    sourceMissing: "Ảnh gốc của lô không còn. Hãy tạo lô mới.",
    characterMissing:
      "Không đọc được ảnh nhân vật của lô. Kiểm tra nhân vật trong Kho rồi tạo lô mới.",
    processingFailed: "Không xử lý được ảnh AI trả về. Bấm Thử lại.",
    internal: "Có lỗi khi tạo ảnh. Bấm Thử lại.",
  },
} as const
