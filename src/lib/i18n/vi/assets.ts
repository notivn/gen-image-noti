// Chuỗi giao diện tiếng Việt - Kho (/assets?tab=characters|backgrounds|logos), /assets/logos/* và Quản trị → Prompt
// mẫu (/settings/prompts, /settings/prompts/*).
export const assets = {
  metaTitle: "Kho",
  title: "Kho",
  description: "Nhân vật, ảnh nền và logo dùng lại khi tạo ảnh.",
  tabsLabel: "Mục trong Kho",
  tabs: {
    characters: "Nhân vật",
    backgrounds: "Ảnh nền",
    logos: "Logo",
  },
  count: (n: number) => `${n} mục`,
  inactive: "Đang tắt",
  isDefault: "Mặc định",
  goStudio: "Mở Tạo ảnh",
  adminOnlyHint: "Chỉ quản trị viên thêm và sửa được mục này.",
  actionsFor: (name: string) => `Thao tác cho ${name}`,
  /** count in a list panel header: all items, or "shown/total" while a filter hides some */
  shownOf: (shown: number, total: number) =>
    shown === total ? `${total} mục` : `${shown}/${total} mục`,
  /** filter column of the Kho tabs (search + labels) */
  filters: {
    title: "Bộ lọc",
    hint: "Gõ để tìm, bấm nhãn để lọc.",
    mode: "Chế độ",
  },
  /** status line of the editors' save bar (prompt mẫu, mẫu logo) */
  noChanges: "Chưa có thay đổi",
  unknownUser: "Hệ thống",
  uploadErrors: {
    unsupported_format:
      "File không phải ảnh hợp lệ. Chọn ảnh JPG, PNG hoặc WebP.",
    unsupported_logo: "Logo cần là file PNG, WebP hoặc SVG.",
    too_large: "Ảnh quá lớn. Chọn ảnh dưới 15 MB.",
    logo_too_large: "Logo quá lớn. Chọn file dưới 5 MB.",
    heic_unsupported:
      "Máy chủ chưa đọc được ảnh HEIC. Trên iPhone, chọn Cài đặt > Camera > Định dạng > Tương thích nhất, hoặc gửi ảnh dạng JPG.",
    invalid_image: "Không đọc được ảnh này. Thử ảnh khác.",
    unsafe_svg:
      "File SVG có nội dung không an toàn (liên kết ngoài hoặc script). Xuất lại logo dạng PNG.",
    empty_logo: "Logo trong suốt hoàn toàn, không có gì để chèn.",
    forbidden: "Bạn không có quyền tải loại ảnh này lên.",
    network: "Mất kết nối khi tải ảnh lên. Kiểm tra mạng rồi thử lại.",
    generic: "Không tải được ảnh lên. Thử lại sau.",
  },
  uploading: "Đang tải lên...",

  validation: {
    invalidId: "Mã không hợp lệ.",
    nameRequired: "Nhập tên.",
    tooLong: (max: number) => `Tối đa ${max} ký tự.`,
    modeInvalid: "Chọn chế độ Feedback hoặc Ghép UGC.",
    bodyShort: "Nội dung prompt cần ít nhất 10 ký tự.",
    variationEmpty: "Biến thể không được để trống.",
    variationsMax: (max: number) => `Tối đa ${max} biến thể.`,
    countRange: (min: number, max: number) =>
      `Nhập số ảnh từ ${min} đến ${max}.`,
    aspectInvalid: "Chọn tỉ lệ khung hợp lệ.",
    providerInvalid: "Chọn nhà cung cấp hợp lệ.",
    tagsMax: (max: number) => `Tối đa ${max} nhãn.`,
    imagesRequired: "Cần ít nhất 1 ảnh mẫu.",
    imagesMax: (max: number) => `Tối đa ${max} ảnh mẫu.`,
    imagesDuplicate: "Ảnh mẫu bị trùng.",
    positionInvalid: "Vị trí logo không hợp lệ. Kéo logo vào trong ảnh.",
    opacityRange: "Độ đậm từ 5% đến 100%.",
    scaleRange: "Kích thước từ 10% đến 100% ô.",
    paddingRange: "Lề từ 0% đến 40% ô.",
  },

  // ---------------------------------------------------------------- Prompt mẫu
  prompts: {
    emptyTitle: "Chưa có prompt mẫu nào",
    emptyDescription:
      "Prompt mẫu quyết định kiểu ảnh: góc chụp, bối cảnh, ánh sáng, người dùng.",
    add: "Thêm prompt mẫu",
    /** Quản trị → Prompt mẫu (/settings/prompts) */
    page: {
      metaTitle: "Prompt mẫu",
      title: "Prompt mẫu",
      description:
        "Kiểu ảnh dùng lại trong Tạo ảnh: prompt chính, biến thể và mặc định. Mẫu bạn gắn sao hiện đầu tiên khi chọn mẫu.",
    },
    star: (name: string) => `Gắn sao ${name}`,
    unstar: (name: string) => `Bỏ sao ${name}`,
    starHint: "Gắn sao để mẫu hiện đầu tiên khi bạn chọn mẫu trong Tạo ảnh.",
    starOn: "Đã gắn sao. Mẫu hiện đầu tiên khi bạn chọn mẫu.",
    starOff: "Đã bỏ sao.",
    starFailed: "Chưa lưu được dấu sao. Thử lại.",
    starredOnly: (n: number) => `Chỉ mẫu gắn sao (${n})`,
    starredGroup: (n: number) => `Đã gắn sao (${n})`,
    otherGroup: (n: number) => `Các mẫu khác (${n})`,
    listLabel: "Danh sách prompt mẫu",
    filterLabel: "Lọc theo chế độ",
    filterAll: "Tất cả",
    panelHint: "Bật, tắt, gắn sao, sửa hoặc chạy thử từng mẫu.",
    searchPlaceholder: "Tìm theo tên, nhãn...",
    searchLabel: "Tìm prompt mẫu",
    variationCount: (n: number) =>
      n === 0 ? "Chưa có biến thể" : `${n} biến thể`,
    defaultCount: (n: number) => `Mặc định ${n} ảnh`,
    updatedBy: (name: string) => `Sửa bởi ${name}`,
    usedIn: (n: number) => `Dùng trong ${n} lô`,
    activeLabel: (name: string) => `Bật mẫu ${name}`,
    activeOn: "Đã bật mẫu. Nhân viên thấy mẫu này trong Tạo ảnh.",
    activeOff: "Đã tắt mẫu. Nhân viên không thấy mẫu này nữa.",
    open: "Mở",
    edit: "Sửa",
    duplicate: "Nhân bản",
    duplicated: "Đã tạo bản sao (đang tắt). Sửa xong thì bật lên.",
    copySuffix: " (bản sao)",
    tryOne: "Chạy thử 1 ảnh",
    delete: "Xoá",
    deleteTitle: (name: string) => `Xoá mẫu "${name}"?`,
    deleteDescription:
      "Mẫu chưa dùng sẽ bị xoá hẳn cùng lịch sử sửa. Mẫu đã dùng trong lô ảnh sẽ chỉ bị tắt để Thư viện vẫn giữ tên mẫu.",
    deleted: "Đã xoá prompt mẫu.",
    archived: (n: number) =>
      `Mẫu đã dùng trong ${n} lô nên được tắt thay vì xoá. Thư viện vẫn giữ tên mẫu.`,
    notFound: "Không tìm thấy prompt mẫu này. Có thể mẫu đã bị xoá.",
    seededNote:
      "Đã có sẵn một số mẫu gợi ý. Bạn sửa lại cho hợp sản phẩm của mình.",
    // form
    newMetaTitle: "Thêm prompt mẫu",
    newTitle: "Thêm prompt mẫu",
    newDescription:
      "Tạo kiểu ảnh dùng lại: nội dung prompt chính và danh sách biến thể.",
    editMetaTitle: "Sửa prompt mẫu",
    sections: {
      basics: "Thông tin chung",
      basicsHint: "Tên và mô tả hiện cho nhân viên khi chọn mẫu.",
      prompt: "Nội dung prompt",
      promptHint:
        "Viết bằng tiếng Anh cho AI hiểu tốt nhất. Có thể dùng biến {{note}} (ghi chú thêm), {{scene}} (mô tả cảnh, Ghép UGC) và {{aspect}} (tỉ lệ khung).",
      variations: "Biến thể",
      variationsHint:
        "Mỗi ảnh trong lô lấy 1 biến thể (góc chụp, bối cảnh, ánh sáng, người). Lô nhiều ảnh hơn số biến thể thì quay vòng.",
      defaults: "Mặc định khi tạo ảnh",
      defaultsHint: "Người tạo ảnh vẫn đổi được trong Tạo ảnh.",
      inspector: "Mặc định, lịch sử và lưu prompt mẫu",
    },
    fields: {
      name: "Tên mẫu",
      namePlaceholder: "Ví dụ: Feedback mỹ phẩm - cầm tay",
      description: "Mô tả ngắn",
      descriptionPlaceholder: "1 dòng giúp nhân viên chọn đúng mẫu",
      tags: "Nhãn (giới tính, ngành hàng, cách dùng)",
      mode: "Chế độ",
      body: "Prompt chính",
      bodyPlaceholder:
        "A realistic smartphone photo of a Vietnamese customer holding the product from the reference image...",
      bodyCount: (n: number, max: number) => `${n}/${max} ký tự`,
      variation: (n: number) => `Biến thể ${n}`,
      variationPlaceholder:
        "Ví dụ: close-up, natural window light, office desk",
      addVariation: "Thêm biến thể",
      bulkPaste: "Dán nhiều dòng",
      bulkTitle: "Dán danh sách biến thể",
      bulkDescription:
        "Mỗi dòng là 1 biến thể. Dòng trống và dòng trùng sẽ được bỏ qua.",
      bulkLabel: "Danh sách biến thể",
      bulkReplace: "Thay toàn bộ",
      bulkAppend: "Thêm vào cuối",
      bulkCount: (n: number) => `${n} biến thể hợp lệ`,
      moveUp: (n: number) => `Đưa biến thể ${n} lên`,
      moveDown: (n: number) => `Đưa biến thể ${n} xuống`,
      remove: (n: number) => `Xoá biến thể ${n}`,
      noVariations:
        "Chưa có biến thể. Mọi ảnh trong lô sẽ dùng chung prompt chính.",
      defaultCount: "Số ảnh mặc định",
      defaultAspect: "Tỉ lệ khung",
      providerPref: "Nhà cung cấp ưu tiên",
      active: "Bật mẫu",
      activeHint: "Tắt thì nhân viên không thấy mẫu trong Tạo ảnh.",
    },
    modes: {
      feedback: "Feedback",
      compose: "Ghép UGC",
    },
    modeHints: {
      feedback: "Từ 1 ảnh gốc ra nhiều ảnh feedback.",
      compose: "Ghép đồ vật với nhân vật.",
    },
    providers: {
      auto: "Tự động",
      random: "Ngẫu nhiên",
      chatgpt: "ChatGPT",
      gemini: "Gemini",
    },
    save: "Lưu prompt mẫu",
    saving: "Đang lưu...",
    created: "Đã tạo prompt mẫu.",
    saved: "Đã lưu prompt mẫu.",
    savedNoChange: "Không có gì thay đổi.",
    invalid: "Còn ô chưa hợp lệ. Bạn kiểm tra các ô được đánh dấu.",
    leaveWarning: "Bạn có thay đổi chưa lưu. Rời trang?",
    history: {
      title: "Lịch sử sửa",
      description:
        "Mỗi lần lưu nội dung tạo 1 bản. Khôi phục sẽ chép bản cũ vào mẫu và tạo bản mới.",
      empty: "Chưa có lịch sử sửa.",
      current: "Bản hiện tại",
      by: (name: string) => `bởi ${name}`,
      variations: (n: number) => `${n} biến thể`,
      show: "Xem nội dung",
      hide: "Ẩn nội dung",
      restore: "Khôi phục",
      restoreTitle: "Khôi phục bản này?",
      restoreDescription:
        "Prompt chính và danh sách biến thể sẽ quay về bản này. Bản hiện tại vẫn nằm trong lịch sử.",
      restored: "Đã khôi phục bản cũ.",
      unsavedFirst: "Lưu hoặc huỷ thay đổi đang sửa trước khi khôi phục.",
    },
  },

  // ---------------------------------------------------------------- Nhân vật
  characters: {
    emptyTitle: "Chưa có nhân vật nào",
    emptyDescription:
      "Thêm ảnh người mẫu (giới tính, độ tuổi, phong cách) để ghép với đồ vật trong chế độ Ghép UGC.",
    add: "Thêm nhân vật",
    listLabel: "Danh sách nhân vật",
    panelHint:
      "Bấm ảnh để xem các dáng. Dùng để ghép mở Tạo ảnh với nhân vật này.",
    searchPlaceholder: "Tìm theo tên, nhãn...",
    searchLabel: "Tìm nhân vật",
    useForCompose: "Dùng để ghép",
    edit: "Sửa",
    delete: "Xoá",
    zoom: (name: string) => `Phóng to ảnh ${name}`,
    alt: (name: string) => `Ảnh nhân vật ${name}`,
    addedBy: (name: string) => `Thêm bởi ${name}`,
    imageCount: (n: number) => `${n} ảnh mẫu`,
    dialog: {
      createTitle: "Thêm nhân vật",
      createDescription:
        "Ảnh rõ mặt, đủ sáng, 1 người. Tải nhiều ảnh với nhiều dáng khác nhau: mỗi ảnh tạo ra sẽ lấy ngẫu nhiên 1 dáng. Ảnh được xoá metadata (GPS, máy chụp) trước khi lưu.",
      editTitle: "Sửa nhân vật",
      editDescription:
        "Đổi tên, nhãn, thêm hoặc bớt ảnh mẫu. Ảnh đầu tiên là ảnh đại diện.",
      image: "Ảnh mẫu",
      imagesHint: (max: number) =>
        `Tối đa ${max} ảnh. Mỗi ảnh tạo ra lấy ngẫu nhiên 1 ảnh mẫu để đa dạng dáng.`,
      pick: "Chọn ảnh",
      addMore: "Thêm ảnh",
      pickHint: "JPG, PNG, WebP. Tối đa 15 MB mỗi ảnh. Chọn được nhiều ảnh.",
      dropHint: "Kéo ảnh vào đây hoặc",
      change: "Đổi ảnh",
      takePhoto: "Chụp ảnh",
      cover: "Đại diện",
      makeCover: (n: number) => `Đặt ảnh ${n} làm đại diện`,
      removeImage: (n: number) => `Bỏ ảnh ${n}`,
      tooMany: (max: number) => `Tối đa ${max} ảnh mẫu, đã bỏ bớt ảnh thừa.`,
      uploadingCount: (done: number, total: number) =>
        `Đang tải ảnh ${done}/${total}`,
      name: "Tên gọi",
      namePlaceholder: "Ví dụ: Chị Lan văn phòng",
      tags: "Nhãn",
      tagsPlaceholder: "nữ, 25-30 tuổi, công sở",
      tagsHint: "Cách nhau bằng dấu phẩy. Giúp chọn nhanh và mô tả cho AI.",
      imageRequired: "Chọn 1 ảnh nhân vật.",
      submitCreate: "Lưu nhân vật",
      submitEdit: "Lưu thay đổi",
      submitting: "Đang lưu...",
    },
    created: "Đã thêm nhân vật.",
    updated: "Đã lưu nhân vật.",
    deleteTitle: (name: string) => `Xoá nhân vật "${name}"?`,
    deleteDescription:
      "Nhân vật chưa dùng sẽ bị xoá hẳn. Nhân vật đã dùng trong lô ảnh sẽ được ẩn khỏi Kho để Thư viện vẫn xem lại được.",
    deleted: "Đã xoá nhân vật.",
    hidden: "Nhân vật đã dùng trong lô ảnh nên được ẩn khỏi Kho.",
    notFound: "Không tìm thấy nhân vật này.",
    notOwner: "Bạn chỉ sửa hoặc xoá được nhân vật do mình thêm.",
    assetInvalid: "Ảnh tải lên không còn hợp lệ. Chọn lại ảnh.",
  },

  // ---------------------------------------------------------------- Nhãn nhân vật
  backgrounds: {
    emptyTitle: "Chưa có ảnh nền nào",
    emptyDescription:
      "Thêm ảnh bối cảnh cố định (phòng khách, văn phòng, quầy shop...) để đặt sản phẩm và nhân vật vào đúng không gian đó khi tạo ảnh.",
    add: "Thêm ảnh nền",
    listLabel: "Danh sách ảnh nền",
    panelHint:
      "Bấm ảnh để xem các góc chụp. Dùng để tạo ảnh mở Tạo ảnh với ảnh nền này.",
    searchPlaceholder: "Tìm theo tên, nhãn...",
    searchLabel: "Tìm ảnh nền",
    useForCompose: "Dùng để tạo ảnh",
    edit: "Sửa",
    delete: "Xoá",
    zoom: (name: string) => `Phóng to ảnh nền ${name}`,
    alt: (name: string) => `Ảnh nền ${name}`,
    addedBy: (name: string) => `Thêm bởi ${name}`,
    imageCount: (n: number) => `${n} góc chụp`,
    dialog: {
      createTitle: "Thêm ảnh nền",
      createDescription:
        "Ảnh bối cảnh rõ, đủ sáng, không có người. Tải nhiều góc chụp của cùng một nơi: mỗi ảnh tạo ra sẽ lấy ngẫu nhiên 1 góc. Ảnh được xoá metadata (GPS, máy chụp) trước khi lưu.",
      editTitle: "Sửa ảnh nền",
      editDescription:
        "Đổi tên, nhãn, thêm hoặc bớt góc chụp. Ảnh đầu tiên là ảnh đại diện.",
      image: "Góc chụp",
      imagesHint: (max: number) =>
        `Tối đa ${max} ảnh. Mỗi ảnh tạo ra lấy ngẫu nhiên 1 góc chụp.`,
      pick: "Chọn ảnh",
      addMore: "Thêm ảnh",
      pickHint: "JPG, PNG, WebP. Tối đa 15 MB mỗi ảnh. Chọn được nhiều ảnh.",
      dropHint: "Kéo ảnh vào đây hoặc",
      change: "Đổi ảnh",
      takePhoto: "Chụp ảnh",
      cover: "Đại diện",
      makeCover: (n: number) => `Đặt ảnh ${n} làm đại diện`,
      removeImage: (n: number) => `Bỏ ảnh ${n}`,
      tooMany: (max: number) => `Tối đa ${max} ảnh, đã bỏ bớt ảnh thừa.`,
      uploadingCount: (done: number, total: number) =>
        `Đang tải ảnh ${done}/${total}`,
      name: "Tên gọi",
      namePlaceholder: "Ví dụ: Phòng khách sáng",
      tags: "Nhãn",
      tagsPlaceholder: "trong nhà, phòng khách, ánh sáng tự nhiên",
      tagsHint: "Cách nhau bằng dấu phẩy. Giúp chọn nhanh và mô tả cho AI.",
      imageRequired: "Chọn 1 ảnh nền.",
      submitCreate: "Lưu ảnh nền",
      submitEdit: "Lưu thay đổi",
      submitting: "Đang lưu...",
    },
    created: "Đã thêm ảnh nền.",
    updated: "Đã lưu ảnh nền.",
    deleteTitle: (name: string) => `Xoá ảnh nền "${name}"?`,
    deleteDescription:
      "Ảnh nền chưa dùng sẽ bị xoá hẳn. Ảnh nền đã dùng trong lô ảnh sẽ được ẩn khỏi Kho để Thư viện vẫn xem lại được.",
    deleted: "Đã xoá ảnh nền.",
    hidden: "Ảnh nền đã dùng trong lô ảnh nên được ẩn khỏi Kho.",
    notFound: "Không tìm thấy ảnh nền này.",
    notOwner: "Bạn chỉ sửa hoặc xoá được ảnh nền do mình thêm.",
    assetInvalid: "Ảnh tải lên không còn hợp lệ. Chọn lại ảnh.",
  },

  tags: {
    manage: "Quản lý nhãn",
    title: "Nhãn nhân vật",
    description:
      "Tạo sẵn các nhãn (giới tính, độ tuổi, phong cách...) để tích chọn khi thêm nhân vật và lọc khi tạo ảnh.",
    addLabel: "Thêm nhãn",
    addPlaceholder: "nữ, 25-30 tuổi, công sở",
    addHint: "Thêm nhiều nhãn cùng lúc, cách nhau bằng dấu phẩy.",
    add: "Thêm",
    empty: "Chưa có nhãn nào. Thêm nhãn đầu tiên ở ô trên.",
    listLabel: "Danh sách nhãn",
    usage: (n: number) => (n ? `${n} nhân vật` : "Chưa dùng"),
    rename: (name: string) => `Đổi tên nhãn ${name}`,
    renameSave: "Lưu tên",
    remove: (name: string) => `Xoá nhãn ${name}`,
    deleteTitle: (name: string) => `Xoá nhãn "${name}"?`,
    deleteDescription: (n: number) =>
      n
        ? `Nhãn sẽ bị gỡ khỏi ${n} nhân vật đang dùng. Nhân vật vẫn giữ nguyên.`
        : "Nhãn chưa gắn cho nhân vật nào.",
    created: (n: number) => (n ? `Đã thêm ${n} nhãn.` : "Các nhãn này đã có."),
    renamed: "Đã đổi tên nhãn.",
    deleted: "Đã xoá nhãn.",
    adminOnly: "Chỉ quản trị viên được đổi tên hoặc xoá nhãn.",
    notFound: "Không tìm thấy nhãn này.",
    exists: (name: string) => `Nhãn "${name}" đã có.`,
    adminHint: "Chỉ quản trị viên đổi tên, xoá được nhãn.",
    // character dialog
    pickLabel: "Nhãn",
    pickHint: "Bấm để chọn nhãn có sẵn, hoặc gõ nhãn mới rồi bấm Thêm.",
    newPlaceholder: "Nhãn mới",
    selected: (n: number, max: number) => `Đã chọn ${n}/${max}`,
    maxReached: (max: number) => `Tối đa ${max} nhãn.`,
  },
  backgroundTags: {
    manage: "Quản lý nhãn",
    title: "Nhãn ảnh nền",
    description:
      "Tạo sẵn các nhãn (trong nhà, ngoài trời, phòng tắm...) để tích chọn khi thêm ảnh nền và lọc khi tạo ảnh.",
    addLabel: "Thêm nhãn",
    addPlaceholder: "trong nhà, phòng khách, quán cà phê",
    addHint: "Thêm nhiều nhãn cùng lúc, cách nhau bằng dấu phẩy.",
    add: "Thêm",
    empty: "Chưa có nhãn nào. Thêm nhãn đầu tiên ở ô trên.",
    listLabel: "Danh sách nhãn",
    usage: (n: number) => (n ? `${n} ảnh nền` : "Chưa dùng"),
    rename: (name: string) => `Đổi tên nhãn ${name}`,
    renameSave: "Lưu tên",
    remove: (name: string) => `Xoá nhãn ${name}`,
    deleteTitle: (name: string) => `Xoá nhãn "${name}"?`,
    deleteDescription: (n: number) =>
      n
        ? `Nhãn sẽ bị gỡ khỏi ${n} ảnh nền đang dùng. Ảnh nền vẫn giữ nguyên.`
        : "Nhãn chưa gắn cho ảnh nền nào.",
    created: (n: number) => (n ? `Đã thêm ${n} nhãn.` : "Các nhãn này đã có."),
    renamed: "Đã đổi tên nhãn.",
    deleted: "Đã xoá nhãn.",
    adminOnly: "Chỉ quản trị viên được đổi tên hoặc xoá nhãn.",
    notFound: "Không tìm thấy nhãn này.",
    exists: (name: string) => `Nhãn "${name}" đã có.`,
    adminHint: "Chỉ quản trị viên đổi tên, xoá được nhãn.",
    // character dialog
    pickLabel: "Nhãn",
    pickHint: "Bấm để chọn nhãn có sẵn, hoặc gõ nhãn mới rồi bấm Thêm.",
    newPlaceholder: "Nhãn mới",
    selected: (n: number, max: number) => `Đã chọn ${n}/${max}`,
    maxReached: (max: number) => `Tối đa ${max} nhãn.`,
  },

  // ---------------------------------------------------------------- Logo
  logos: {
    emptyTitle: "Chưa có logo nào",
    emptyDescription:
      "Tải logo nền trong suốt, kéo logo tới vị trí bạn muốn trên ảnh, chọn độ đậm, rồi lưu thành mẫu để chèn vào ảnh.",
    add: "Thêm logo",
    listLabel: "Danh sách mẫu logo",
    panelHint:
      "Vị trí và độ đậm logo trên ảnh. Chọn khi tạo ảnh hoặc chèn trong Thư viện.",
    edit: "Sửa",
    setDefault: "Đặt làm mặc định",
    unsetDefault: "Bỏ mặc định",
    defaultSet: (name: string) => `Đã đặt "${name}" làm logo mặc định.`,
    defaultUnset: "Đã bỏ logo mặc định.",
    delete: "Xoá",
    deleteTitle: (name: string) => `Xoá mẫu logo "${name}"?`,
    deleteDescription:
      "Ảnh đã chèn logo trước đây vẫn giữ nguyên. Lô ảnh đang chạy dùng mẫu này sẽ xuất ảnh không có logo.",
    deleted: "Đã xoá mẫu logo.",
    notFound: "Không tìm thấy mẫu logo này.",
    alt: (name: string) => `Logo của mẫu "${name}"`,
    zoom: (name: string) => `Phóng to logo của mẫu "${name}"`,
    placementSummary: (position: string, opacity: number) =>
      `${position} · đậm ${opacity}%`,
    /** where the logo sits, in words (src/lib/logo-grid.ts positionArea) */
    positionName: (
      v: "top" | "middle" | "bottom",
      h: "left" | "center" | "right"
    ) =>
      v === "middle" && h === "center"
        ? "Chính giữa"
        : `${{ top: "Trên", middle: "Giữa", bottom: "Dưới" }[v]} ${{ left: "trái", center: "giữa", right: "phải" }[h]}`,
    staffHint:
      "Bạn có thể chọn mẫu logo khi tạo ảnh hoặc trong Thư viện. Chỉ quản trị viên sửa được.",
    // editor
    newMetaTitle: "Thêm mẫu logo",
    newTitle: "Thêm mẫu logo",
    newDescription:
      "Tải logo, kéo tới vị trí bạn muốn trên ảnh và chọn độ đậm. Xem trước giống hệt ảnh xuất ra.",
    editMetaTitle: "Sửa mẫu logo",
    sections: {
      logo: "File logo",
      logoHint:
        "PNG hoặc SVG nền trong suốt (WebP cũng được). Viền trong suốt thừa được tự cắt bớt.",
      position: "Vị trí",
      positionHint:
        "Kéo logo trên ảnh, bấm vào ảnh, hoặc căn nhanh. Có thể đặt giữa 2 ô hoặc ở chính giữa ảnh.",
      look: "Độ đậm và kích thước",
      preview: "Vị trí trên ảnh",
      settings: "Cài đặt và lưu mẫu logo",
      previewHint:
        "Kéo logo tới bất kỳ đâu, hoặc bấm vào ảnh để đặt logo ở đó. Logo tự bắt dính vào giữa ô, đường lưới và chính giữa ảnh. Vị trí tính giống hệt khi xuất file.",
    },
    fields: {
      name: "Tên mẫu",
      namePlaceholder: "Ví dụ: Logo góc phải dưới",
      file: "Logo",
      pick: "Chọn file logo",
      replace: "Đổi file logo",
      pickHint: "PNG, SVG, WebP. Tối đa 5 MB.",
      positionText: (x: number, y: number) =>
        `Tâm logo: ngang ${x}%, dọc ${y}%`,
      positionX: "Ngang (trái → phải)",
      positionY: "Dọc (trên → dưới)",
      alignH: "Căn ngang",
      alignV: "Căn dọc",
      alignLeft: "Trái",
      alignCenterH: "Giữa",
      alignRight: "Phải",
      alignTop: "Trên",
      alignMiddle: "Giữa",
      alignBottom: "Dưới",
      alignLabel: (axis: string, where: string) => `${axis}: ${where}`,
      snap: "Bắt dính lưới",
      snapHint:
        "Khi kéo gần, logo tự hít vào giữa ô, đường giữa 2 ô và chính giữa ảnh.",
      handle:
        "Logo. Kéo để di chuyển, hoặc dùng phím mũi tên (giữ Shift để dịch nhanh).",
      moveArea: "Bấm vào ảnh để đặt logo tại đó",
      opacity: "Độ đậm",
      scale: "Kích thước (so với ô)",
      padding: "Lề trong ô",
      percent: (n: number) => `${n}%`,
      isDefault: "Mẫu mặc định",
      isDefaultHint: "Tự chọn sẵn khi tạo ảnh và chèn logo trong Thư viện.",
    },
    preview: {
      sample: "Ảnh mẫu",
      aspectLabel: "Tỉ lệ ảnh mẫu",
      testImage: "Ảnh của bạn",
      pickTest: "Thử trên ảnh của bạn",
      changeTest: "Đổi ảnh thử",
      removeTest: "Bỏ ảnh thử",
      testHint: "Ảnh thử chỉ dùng để xem trước, không lưu lại.",
      showGrid: "Hiện lưới",
      real: "Xem ảnh thật",
      realHint: "Máy chủ ghép logo đúng như khi xuất file.",
      rendering: "Đang ghép...",
      realAlt: "Ảnh xem trước đã ghép logo",
      noLogo: "Chọn file logo để xem trước.",
      sampleAlt: "Ảnh mẫu để xem trước logo",
      failed: "Không ghép được ảnh xem trước. Thử lại.",
    },
    save: "Lưu mẫu logo",
    saving: "Đang lưu...",
    created: "Đã lưu mẫu logo.",
    saved: "Đã lưu mẫu logo.",
    invalid: "Còn ô chưa hợp lệ. Bạn kiểm tra các ô được đánh dấu.",
    logoRequired: "Chọn file logo.",
    assetInvalid: "File logo không còn hợp lệ. Tải lại logo.",
  },
} as const
