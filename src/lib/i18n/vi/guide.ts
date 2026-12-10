// Hướng dẫn (/guide): step-by-step guide of the whole app, in the recommended order (owner 2026-12-10: tạo nhân vật
// mẫu trước để mọi ảnh giữ cùng khuôn mặt và dáng người; cần đồng bộ bối cảnh thì thêm ảnh nền).

export type GuideStepKey =
  "character" | "background" | "prompt" | "studio" | "library" | "logo"

export const guide = {
  metaTitle: "Hướng dẫn",
  title: "Hướng dẫn sử dụng",
  description:
    "Làm lần lượt từ trên xuống. Tạo nhân vật mẫu trước để mọi ảnh sau giữ cùng khuôn mặt và dáng người.",

  labels: {
    stepNumber: (n: number) => `Bước ${n}`,
    why: "Vì sao nên làm",
    how: "Cách làm",
    tips: "Mẹo",
    done: "Đã xong",
    todo: "Chưa làm",
    optional: "Tuỳ chọn",
    first: "Làm trước tiên",
    next: "Bước tiếp theo",
  },

  /** right column (phones: the card on top) */
  progress: {
    label: "Tiến độ của bạn",
    title: "Tiến độ của bạn",
    hint: "Bấm vào một bước để tới phần hướng dẫn của bước đó.",
    count: (done: number, total: number) => `Đã xong ${done}/${total} bước`,
    nextLine: (title: string) => `Nên làm tiếp: ${title}`,
    allDone: "Bạn đã làm đủ các bước. Mở Tạo ảnh để tạo lô mới bất cứ lúc nào.",
    jump: (title: string, status: string) => `${title}: ${status}`,
    adminLink: "Quản trị",
    faqLink: "Câu hỏi thường gặp",
  },

  /** the page's one brand button: the next required step, or a new batch once they are done */
  brand: {
    character: "Tạo nhân vật mẫu",
    studio: "Tạo lô ảnh đầu tiên",
    done: "Tạo ảnh mới",
  } as Record<string, string>,

  noAiAccountStaff:
    "Chưa có tài khoản AI nào đang bật. Quản trị viên cần thêm tài khoản ChatGPT hoặc Gemini trước khi bạn tạo ảnh được.",
  noAiAccountAdmin:
    "Chưa có tài khoản AI nào đang bật. Thêm ít nhất 1 tài khoản ChatGPT hoặc Gemini để tạo ảnh.",
  addAiAccount: "Thêm tài khoản AI",

  angles: {
    label: "Nên có các góc",
    items: [
      "Chính diện",
      "Nghiêng 3/4",
      "Nghiêng 90°",
      "Sau lưng",
      "Toàn thân",
      "Cận mặt",
    ],
  },

  steps: {
    character: {
      title: "Tạo nhân vật mẫu",
      hint: "Một người mẫu cố định cho mọi ảnh: cùng khuôn mặt, cùng dáng người.",
      why: "AI giữ khuôn mặt và cơ thể theo ảnh nhân vật bạn chọn. Dùng cùng một nhân vật cho nhiều lô thì ảnh nhìn như của cùng một khách hàng thật, không bị mỗi ảnh một gương mặt.",
      how: [
        "Mở Kho, tab Nhân vật, bấm Thêm nhân vật.",
        "Tải 1-12 ảnh của cùng một người: chính diện, nghiêng, toàn thân, cận mặt. Một ảnh ghép nhiều góc (bảng nhân vật) cũng được.",
        "Đặt tên dễ nhớ (ví dụ: Nữ 25 tóc thẳng) và gắn nhãn nữ / nam, dáng / chân dung để lọc nhanh.",
        "Lưu. Nhân vật hiện ở Kho và trong ô Nhân vật của Tạo ảnh.",
      ],
      tips: [
        "Kho có sẵn 6 nhân vật mẫu (nam, nữ, chân dung, toàn thân). Dùng luôn hoặc thay bằng người mẫu của bạn.",
        "Ảnh nền trơn, đủ sáng, mặc đồ đơn giản: AI tách người dễ hơn và ít đổi mặt hơn.",
        "Mặt chưa giống: thêm ảnh ở nhiều góc hơn, nhất là ảnh cận mặt rõ nét.",
      ],
      done: (n: number) => `Kho đang có ${n} nhân vật`,
      todo: "Kho chưa có nhân vật nào",
      action: "Mở Kho nhân vật",
    },
    background: {
      title: "Thêm ảnh nền (nếu cần đồng bộ bối cảnh)",
      hint: "Shop, phòng khách, văn phòng... nơi bạn muốn mọi ảnh cùng một khung cảnh.",
      why: "Không chọn ảnh nền thì AI tự nghĩ ra bối cảnh, mỗi ảnh một nơi. Khi cần cả loạt ảnh như chụp tại cùng shop hoặc cùng căn phòng, chọn một ảnh nền trong Kho.",
      how: [
        "Mở Kho, tab Ảnh nền, bấm Thêm ảnh nền.",
        "Tải 1-12 ảnh chụp cùng một nơi ở nhiều góc (cửa shop, quầy, kệ hàng, góc phòng).",
        "Đặt tên và gắn nhãn (ví dụ: shop, phòng khách, ngoài trời).",
        "Khi tạo ảnh, chọn ảnh nền ở ô Ảnh nền. Mỗi ảnh trong lô lấy ngẫu nhiên 1 góc chụp.",
      ],
      tips: [
        "Chụp ngang tầm mắt, đủ sáng, không có người: AI đặt nhân vật vào dễ hơn.",
        "Không cần đồng bộ bối cảnh thì bỏ qua bước này.",
      ],
      done: (n: number) => `Kho đang có ${n} ảnh nền`,
      todo: "Chưa có ảnh nền (không bắt buộc)",
      action: "Mở Kho ảnh nền",
    },
    prompt: {
      title: "Chọn prompt mẫu và gắn sao",
      hint: "Kiểu ảnh dùng lại: nội dung prompt chính và các biến thể góc chụp, ánh sáng.",
      why: "Mỗi prompt mẫu là một kiểu ảnh (cầm tay, selfie gương, mở hộp...). Mỗi ảnh trong lô dùng một biến thể khác nhau nên cả lô đa dạng mà vẫn đúng kiểu.",
      how: [
        "Mở Tạo ảnh, bấm ô Prompt mẫu để xem danh sách, lọc theo nhãn hoặc gõ tìm.",
        "Bấm ngôi sao ở mẫu hay dùng. Mẫu gắn sao luôn hiện đầu danh sách (sao là của riêng bạn).",
        "Chọn mẫu hợp sản phẩm, đọc mô tả và số biến thể trước khi tạo.",
      ],
      tips: ["Chưa có mẫu hợp: ghi thêm yêu cầu ở ô Ghi chú thêm khi tạo ảnh."],
      adminTip:
        "Bạn là quản trị viên: thêm, sửa, bật / tắt mẫu ở Quản trị, Prompt mẫu.",
      adminAction: "Quản lý prompt mẫu",
      done: (n: number) => `Bạn đã gắn sao ${n} mẫu`,
      todo: "Bạn chưa gắn sao mẫu nào",
      action: "Chọn mẫu ở Tạo ảnh",
    },
    studio: {
      title: "Tạo ảnh",
      hint: "Hai chế độ: Feedback từ ảnh gốc và Ghép UGC.",
      why: "Một lần bấm tạo ra 1-20 ảnh. Hệ thống chia ảnh cho các tài khoản AI và tự xử lý ảnh sau khi tạo.",
      how: [
        "Feedback từ ảnh gốc: tải 1 ảnh sản phẩm, chọn prompt mẫu, ghi chú thêm nếu cần.",
        "Ghép UGC: tải ảnh đồ vật, chọn nhân vật (bắt buộc), ảnh nền (tuỳ chọn), viết mô tả cảnh.",
        "Tô đồ vật bằng bút tô để AI giữ đúng sản phẩm (nên làm với Ghép UGC).",
        "Chọn số lượng và tỉ lệ khung. Tùy chọn nâng cao: nhà cung cấp AI, logo chèn sẵn.",
        "Bấm Tạo N ảnh. Bạn sang trang lô để xem tiến độ.",
      ],
      tips: [
        "Ảnh sản phẩm rõ nét, chụp thẳng, ít vật thừa cho kết quả tốt nhất.",
        "Rời trang khi đang tạo không sao: lô vẫn chạy trên máy chủ.",
      ],
      done: (n: number) => `Bạn đã tạo ${n} lô ảnh`,
      todo: "Bạn chưa tạo lô ảnh nào",
      action: "Mở Tạo ảnh",
    },
    library: {
      title: "Xem, tải và quản lý ảnh trong Thư viện",
      hint: "Theo dõi tiến độ, phóng to, tải về, sắp xếp lô ảnh.",
      why: "Mọi lô ảnh nằm ở Thư viện: xem lại, tải về, tạo thêm với đúng cài đặt cũ mà không phải chọn lại từ đầu.",
      how: [
        "Mở một lô để xem từng ảnh: ảnh xong hiện ngay, không cần chờ cả lô.",
        "Bấm ảnh để phóng to. Tải 1 ảnh, nhiều ảnh (gói .zip) hoặc cả lô.",
        "Đổi tên lô, xếp vào thư mục, gắn thẻ để tìm lại nhanh.",
        "Ảnh lỗi: bấm Thử lại. Muốn thêm ảnh giống lô này: Tạo lại với cài đặt này.",
        "Chèn logo sau khi tạo ngay trong trang lô.",
      ],
      tips: ["Lọc theo trạng thái, chế độ, thư mục, thẻ ở cột Bộ lọc."],
      done: (n: number) => `Thư viện có ${n} lô của bạn`,
      todo: "Thư viện của bạn còn trống",
      action: "Mở Thư viện",
    },
    logo: {
      title: "Logo (tuỳ chọn)",
      hint: "Chèn logo vào ảnh theo lưới 6x6, chỉnh độ đậm và kích thước.",
      why: "Ảnh đăng lên kênh của shop có logo thì khó bị lấy dùng lại. Logo được chèn lúc tạo ảnh hoặc chèn sau trong Thư viện.",
      how: [
        "Quản trị viên thêm logo ở Kho, tab Logo: tải PNG / SVG nền trong suốt.",
        "Bấm 1 ô trên lưới 6x6 để chọn vị trí, chỉnh độ đậm và kích thước, xem trước rồi lưu.",
        "Khi tạo ảnh, chọn logo ở Tùy chọn nâng cao, hoặc chèn sau ở trang lô.",
      ],
      tips: ["Bật Mẫu mặc định để logo tự được chọn sẵn mỗi lần tạo ảnh."],
      done: (n: number) => `Kho có ${n} mẫu logo`,
      todo: "Chưa có mẫu logo (không bắt buộc)",
      action: "Mở Kho logo",
      adminAction: "Thêm logo",
    },
  },

  admin: {
    title: "Dành cho quản trị viên",
    hint: "Cài đặt chung của cả đội. Nhân viên không thấy phần này.",
    items: {
      aiAccounts: {
        title: "Tài khoản AI",
        body: "Thêm tài khoản ChatGPT, Gemini dùng để tạo ảnh. Token, cookie chỉ nằm trong gateway. Dùng tài khoản riêng cho việc tạo ảnh.",
      },
      prompts: {
        title: "Prompt mẫu",
        body: "Thêm, sửa, bật / tắt prompt mẫu và biến thể cho cả đội.",
      },
      imageProcessing: {
        title: "Xử lý ảnh",
        body: "Gỡ watermark Gemini nhìn thấy được, xoá metadata AI, ghi EXIF điện thoại, xuất JPG.",
      },
      users: {
        title: "Người dùng",
        body: "Tạo tài khoản nhân viên, đổi vai trò, đặt lại mật khẩu, khoá tài khoản.",
      },
      updates: {
        title: "Cập nhật",
        body: "Xem phiên bản đang chạy và cập nhật ngay trên giao diện.",
      },
    },
    open: (title: string) => `Mở ${title}`,
    honesty:
      "Ảnh đã xử lý vẫn có thể bị công cụ phát hiện ảnh AI nhận ra. Hệ thống không cam kết ảnh không còn dấu vết AI.",
  },

  faq: {
    title: "Câu hỏi thường gặp",
    hint: "Bấm vào câu hỏi để xem cách xử lý.",
    items: [
      {
        q: "Khuôn mặt nhân vật trong ảnh chưa giống?",
        a: "Thêm ảnh nhân vật ở nhiều góc, nhất là ảnh cận mặt rõ nét, nền trơn. Dùng đúng một nhân vật cho cả lô. Ghép UGC giữ mặt tốt hơn khi ảnh đồ vật đã được tô.",
      },
      {
        q: "Ảnh báo lỗi Không tạo được ảnh?",
        a: "Bấm Thử lại trên ô đó hoặc Thử lại N ảnh lỗi. AI từ chối nhiều lần: sửa ghi chú hoặc mô tả (bỏ từ nhạy cảm, tên thương hiệu), hoặc đổi nhà cung cấp ở Tùy chọn nâng cao.",
      },
      {
        q: "Ảnh đứng ở trạng thái Đang chờ tài khoản AI?",
        a: "Mọi tài khoản AI đang bận hoặc hết lượt. Ảnh tự chạy khi có tài khoản rảnh. Chờ lâu thì báo quản trị viên kiểm tra trang Tài khoản AI.",
      },
      {
        q: "Bối cảnh mỗi ảnh một khác?",
        a: "Chọn một ảnh nền trong Kho ở ô Ảnh nền khi tạo ảnh. Không chọn ảnh nền thì AI tự nghĩ ra bối cảnh.",
      },
      {
        q: "Sản phẩm trong ảnh bị đổi màu, đổi chữ?",
        a: "Dùng ảnh sản phẩm rõ nét, chụp thẳng. Tô kín sản phẩm bằng bút tô để AI giữ đúng vật.",
      },
      {
        q: "Ảnh còn bị nhận ra là ảnh AI không?",
        a: "Hệ thống gỡ watermark Gemini nhìn thấy được, xoá metadata AI và ghi EXIF như ảnh điện thoại, nhưng không cam kết ảnh không còn dấu vết AI: công cụ phát hiện ảnh AI vẫn có thể nhận ra.",
      },
    ],
  },
} as const
