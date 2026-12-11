// Vietnamese copy of the AI accounts feature: /settings/ai-accounts UI, gateway error messages shown to users
// (src/server/gateways/errors.ts) and translations of chatgpt2api / Gemini gateway messages (gateway-zh.ts).
// Pure data (client + server + worker safe). No em dash (src/lib/no-em-dash.test.ts).

const dateFmt = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
})
const timeFmt = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
})

/** "dd/MM" built from parts: vi-VN Intl prints "18-12" for day + month only on some ICU versions. */
function dayMonth(d: Date): string {
  const parts = dateFmt.formatToParts(d)
  const day = parts.find((p) => p.type === "day")?.value ?? ""
  const month = parts.find((p) => p.type === "month")?.value ?? ""
  return `${day}/${month}`
}

/** "14:30" today, "14:30 12/12" on another day (Vietnam time). */
export function formatVnShort(iso: string, now = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const time = timeFmt.format(d)
  return dayMonth(d) === dayMonth(now) ? time : `${time} ${dayMonth(d)}`
}

/** "12/12" (Vietnam time). */
export function formatVnDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "" : dayMonth(d)
}

export const aiAccounts = {
  metaTitle: "Tài khoản AI",
  title: "Tài khoản AI",
  description:
    "Các kết nối ChatGPT và Gemini dùng để tạo ảnh. Token và cookie chỉ nằm trong gateway, ứng dụng không lưu.",
  providers: { chatgpt: "ChatGPT", gemini: "Gemini" },

  /** GatewayError.userMessage by code (shown on failed images and in account cards). */
  errors: {
    auth_failed: {
      chatgpt:
        "Tài khoản ChatGPT cần đăng nhập lại. Quản trị viên vào Tài khoản AI để gia hạn hoặc thêm lại tài khoản.",
      gemini:
        "Cookie Gemini đã hết hạn. Quản trị viên vào Tài khoản AI, bấm Đổi cookie trên tài khoản đó.",
    },
    usage_limit:
      "Tài khoản AI đã hết lượt tạo ảnh. Ảnh sẽ chạy bằng tài khoản khác hoặc chờ tới lúc được cấp lại.",
    no_image:
      "AI không trả về ảnh nào (có thể nội dung bị từ chối). Bạn thử đổi mô tả rồi tạo lại.",
    content_policy:
      "AI từ chối nội dung này. Bạn thử đổi mô tả hoặc ảnh tham chiếu.",
    timeout: "AI phản hồi quá lâu. Hệ thống sẽ thử lại.",
    busy: "Dịch vụ AI đang bận. Hệ thống sẽ thử lại sau ít phút.",
    bad_request:
      "Yêu cầu gửi AI chưa hợp lệ (ảnh tham chiếu hoặc mô tả). Bạn kiểm tra lại rồi tạo lại.",
    internal: "Dịch vụ AI gặp lỗi. Hệ thống sẽ thử lại.",
    GATEWAY_UNAVAILABLE:
      "Chưa kết nối được dịch vụ AI (gateway). Quản trị viên kiểm tra gateway đã chạy và khóa kết nối đúng.",
    cancelled: "Đã huỷ yêu cầu tạo ảnh.",
    notConfigured: {
      chatgpt:
        "Chưa cấu hình gateway ChatGPT (thiếu CHATGPT_GATEWAY_AUTH_KEY).",
      gemini: "Chưa cấu hình gateway Gemini (thiếu GEMINI_GATEWAY_API_KEY).",
    },
    geminiAccountGone:
      "Tài khoản Gemini này không còn trên gateway. Quản trị viên vào Tài khoản AI để thêm lại.",
    unknownAccount: "Mã tài khoản ChatGPT không hợp lệ.",
  },

  /** chatgpt2api / Gemini gateway messages (Chinese, English or the gateway's own Vietnamese) -> Vietnamese. */
  gatewayText: {
    badKey:
      "Khóa kết nối gateway không khớp. Kiểm tra CHATGPT_GATEWAY_AUTH_KEY.",
    needAdmin: "Thao tác cần quyền quản trị gateway.",
    sensitive: "Nội dung chứa từ nhạy cảm nên gateway từ chối.",
    reviewFailed: "Nội dung không qua kiểm duyệt của gateway.",
    reviewDown:
      "Dịch vụ kiểm duyệt của gateway tạm thời không khả dụng. Thử lại sau.",
    noAccount:
      "Gateway chưa có tài khoản ChatGPT khả dụng. Thêm tài khoản hoặc chờ tài khoản được cấp lại lượt.",
    quota:
      "Tài khoản ChatGPT đang bị giới hạn hoặc hết lượt tạo ảnh. Thử lại sau hoặc thêm tài khoản khác.",
    timeout: "Yêu cầu tạo ảnh quá lâu (timeout). Hệ thống sẽ thử lại.",
    needPlus: "Model này cần tài khoản ChatGPT Plus, Team hoặc Pro.",
    toolError: "Công cụ tạo ảnh của ChatGPT gặp lỗi. Hệ thống sẽ thử lại.",
    promptRequired: "Thiếu mô tả ảnh (prompt).",
    imageInvalid: "Ảnh tham chiếu không hợp lệ hoặc rỗng.",
    imageTooLarge: "Ảnh tham chiếu quá lớn.",
    geminiNoImage: "Gemini không trả về ảnh sinh nào.",
    geminiNotReady:
      "Gemini chưa sẵn sàng (chưa có cookie hoặc đang khởi động).",
    geminiCookie: "Cookie Gemini không hợp lệ hoặc đã hết hạn.",
    geminiBusy: "Gemini đang bận với một lượt khác. Thử lại sau ít phút.",
    sessionExpired:
      "Phiên đăng nhập OpenAI đã hết hạn (10 phút) hoặc không còn. Bấm tạo lại link đăng nhập.",
    stateMismatch:
      "URL callback không khớp phiên hiện tại (có thể đã mở link đăng nhập hai lần). Tạo lại link rồi đăng nhập lại.",
    noCode:
      "URL callback không có mã code. Copy đủ địa chỉ trên thanh trình duyệt sau khi đăng nhập.",
    noState: "Thiếu phiên đăng nhập. Tạo lại link đăng nhập.",
    badCallback:
      "Không đọc được URL callback. Copy lại đúng địa chỉ trên thanh trình duyệt.",
    exchangeRejected:
      "OpenAI từ chối đổi mã lấy token (mã đã dùng hoặc đã hết hạn). Tạo lại link rồi đăng nhập lại.",
    noRefresh:
      "OpenAI không trả refresh token (mã có thể đã được dùng). Đăng nhập lại.",
    exchangeNetwork:
      "Gateway không kết nối được OpenAI để đổi token. Thử lại sau.",
    emptyAccess: "OpenAI trả access token rỗng. Đăng nhập lại.",
    accountNotFound: "Không tìm thấy tài khoản này trên gateway.",
    tokensRequired: "Thiếu access token.",
    tokenOtherAccount:
      "Token này thuộc một tài khoản khác đã có trong gateway.",
    refreshMissing:
      "Tài khoản không có refresh token nên không gia hạn được. Dùng Đăng nhập OpenAI để thêm lại.",
    refreshInvalid: "Refresh token đã bị thu hồi. Đăng nhập OpenAI lại.",
    operationFailed: "Gateway xử lý thất bại. Thử lại sau.",
    generic:
      "Gateway báo lỗi. Kiểm tra tài khoản trong trang Tài khoản AI hoặc console gateway.",
  },

  /** Admin API of the gateways (add / delete / renew / cookies). */
  admin: {
    notConfiguredChatgpt:
      "Chưa đặt CHATGPT_GATEWAY_AUTH_KEY. Thêm khóa vào .env (giống khóa của gateway) rồi khởi động lại ứng dụng.",
    notConfiguredGeminiKey:
      "Chưa đặt GEMINI_GATEWAY_API_KEY. Thêm khóa vào .env (giống API_KEYS của gateway) rồi khởi động lại ứng dụng.",
    notConfiguredGemini:
      "Chưa cấu hình gateway Gemini (GEMINI_GATEWAYS hoặc GEMINI_GATEWAY_URL trong .env).",
    notConfiguredGeminiAdmin:
      "Chưa đặt GEMINI_GATEWAY_ADMIN_PASSWORD. Đặt bằng mật khẩu quản trị của gateway Gemini rồi khởi động lại ứng dụng.",
    unreachable: (what: string) =>
      `Chưa kết nối được ${what}. Kiểm tra container gateway đang chạy (docker compose ps) rồi bấm Thử lại.`,
    badAuthKey:
      "CHATGPT_GATEWAY_AUTH_KEY không khớp với khóa của gateway ChatGPT.",
    badGeminiAdmin:
      "Email hoặc mật khẩu quản trị gateway Gemini không đúng (GEMINI_GATEWAY_ADMIN_EMAIL / GEMINI_GATEWAY_ADMIN_PASSWORD).",
    geminiAdminDisabled:
      "Gateway Gemini chưa đặt ADMIN_PASSWORD nên không quản trị được từ xa.",
    httpError: (what: string, status: number) =>
      `${what} (gateway trả ${status}).`,
    readAccountsFailed: "Không đọc được danh sách tài khoản",
    readSettingsFailed:
      "Không đọc được cấu hình gateway ChatGPT (gateway chạy chưa?).",
    saveSettingsFailed: "Lưu cấu hình gateway lỗi",
    oauthStartFailed: "Không mở được phiên đăng nhập",
    oauthFinishFailed: "Đăng nhập OpenAI thất bại",
    addFailed: "Không thêm được tài khoản",
    deleteFailed: "Không xoá được tài khoản",
    refreshFailed: "Không gia hạn được",
    enableFailed: "Không đổi được trạng thái tài khoản trên gateway",
    readAccountFailed: "Không đọc được tài khoản",
    invalidSession: "Gateway trả phiên đăng nhập không hợp lệ.",
    invalidAuthorizeUrl: "Gateway trả link đăng nhập không hợp lệ.",
    foreignAuthorizeUrl:
      "Gateway trả link đăng nhập không phải của OpenAI. Đã chặn.",
    foreignRedirect: "Gateway dùng địa chỉ callback lạ. Đã chặn.",
    callbackEmpty: "Bạn chưa dán URL callback.",
    callbackTooLong: "URL callback quá dài.",
    codeInvalid: "Mã code không hợp lệ. Hãy dán nguyên URL trên thanh địa chỉ.",
    callbackInvalid: "URL callback không hợp lệ.",
    callbackPrefix:
      "URL callback phải bắt đầu bằng https://platform.openai.com/auth/callback",
    callbackHost: "URL callback phải thuộc platform.openai.com.",
    callbackOpenAiError:
      "OpenAI báo đăng nhập thất bại. Tạo lại link rồi đăng nhập lại.",
    callbackOtherSession:
      "URL callback thuộc một phiên đăng nhập khác. Dùng link đăng nhập mới nhất rồi dán lại.",
    sessionInvalid: "Phiên đăng nhập không hợp lệ. Tạo lại link đăng nhập.",
    tokenFormat: 'Access token không đúng dạng (chuỗi dài bắt đầu bằng "eyJ").',
    tokenExpired: "Access token này đã hết hạn. Lấy token mới rồi dán lại.",
    tokenRemoved:
      "Gateway kiểm tra thấy token không dùng được nên đã loại bỏ. Lấy token mới.",
    tokenNoAccount: "Gateway không trả tài khoản vừa thêm. Kiểm tra lại token.",
    deleteNotDone: "Gateway không xoá được tài khoản này.",
    refreshRevoked:
      "Refresh token của tài khoản này đã bị thu hồi. Đăng nhập OpenAI lại.",
    refreshManual:
      "Tài khoản thêm bằng access token dán tay không có refresh token nên không gia hạn được. Dùng Đăng nhập OpenAI.",
    refreshNotDone: "Gateway gia hạn thất bại.",
    badAccountData: "Gateway trả dữ liệu tài khoản không hợp lệ.",
    geminiLoginFailed: (status: number) =>
      `Đăng nhập quản trị gateway Gemini lỗi (${status}).`,
    geminiNoToken: "Gateway Gemini không trả token đăng nhập.",
    geminiError: (status: number) => `Gateway Gemini trả lỗi ${status}.`,
  },

  /** chatgpt2api account status_reason_code -> Vietnamese (services/account_view.py `_status`). */
  chatgptReason: {
    disabled: "Tài khoản đã bị tắt trên gateway.",
    auth_invalid:
      "Gateway xác nhận phiên đăng nhập ChatGPT đã hết hiệu lực. Cần đăng nhập lại.",
    credentials_unavailable:
      "Access token đã hết hạn và không có refresh token. Xoá rồi thêm lại (nên dùng Đăng nhập OpenAI để tự gia hạn).",
    image_quota_exhausted: "Đã hết lượt tạo ảnh, chờ tới lúc được cấp lại.",
    verification_pending: "Đang kiểm tra trạng thái tài khoản.",
    remote_check_failed:
      "Lần kiểm tra gần nhất bị lỗi, chưa xác nhận tài khoản hỏng.",
    access_token_refresh_required:
      "Access token đã hết hạn, gateway sẽ tự gia hạn bằng refresh token.",
  },

  sync: {
    geminiNotReady:
      "Gemini chưa sẵn sàng (cookie lỗi hoặc hết hạn). Bấm Đổi cookie hoặc Kết nối lại.",
    geminiDisabled: "Tài khoản đang tắt trên gateway Gemini.",
  },

  validation: {
    accountInvalid: "Tài khoản không hợp lệ. Tải lại trang rồi thử lại.",
    riskRequired: "Bạn cần tích ô đã đọc và chấp nhận rủi ro.",
    labelRequired: "Nhập tên gọi.",
    labelTooLong: (n: number) => `Tên gọi tối đa ${n} ký tự.`,
    priorityInvalid: "Thứ tự ưu tiên là số nguyên từ 0 đến 999.",
    modelInvalid: "Tên model không hợp lệ.",
    tokenRequired: "Dán access token.",
    tokenFormat: 'Access token không đúng dạng (chuỗi dài bắt đầu bằng "eyJ").',
    sessionInvalid: "Phiên đăng nhập không hợp lệ. Bấm tạo lại link đăng nhập.",
    callbackRequired: "Dán địa chỉ trang sau khi đăng nhập.",
    cookiesTooLong:
      "Nội dung dán quá dài. Chỉ copy giá trị của dòng Cookie (request app của gemini.google.com).",
    cookiesRequired: "Dán cả dòng Cookie của gemini.google.com.",
    cookiesFormat:
      "Không đọc được cookie trong nội dung đã dán. Copy giá trị của dòng Cookie (dạng tên=giá trị; tên=giá trị).",
    cookiesNoPsid:
      "Không thấy __Secure-1PSID. Copy cả dòng Cookie của request app trên gemini.google.com (đang đăng nhập).",
    cookiesNoPsidts:
      "Thiếu __Secure-1PSIDTS. Tải lại trang Gemini rồi copy lại cả dòng Cookie.",
    cookiesOnlyPair:
      "Chỉ có __Secure-1PSID và __Secure-1PSIDTS. Google giờ cần cả dòng Cookie (có SID, HSID, SAPISID...), làm theo các bước bên trên.",
    psidFormat:
      "Giá trị __Secure-1PSID không đúng dạng (chuỗi dài, thường bắt đầu bằng g.a000). Copy lại cả dòng Cookie.",
    psidtsFormat:
      "Giá trị __Secure-1PSIDTS không đúng dạng (chuỗi dài, thường bắt đầu bằng sidts-). Copy lại cả dòng Cookie.",
  },

  // ---------------------------------------------------------------- page UI
  page: {
    fakeTitle: "Đang chạy chế độ giả lập",
    fakeDescription:
      "GATEWAY_FAKE=1: ứng dụng không gọi gateway thật. Tài khoản và ảnh ở đây chỉ để thử giao diện.",
    retry: "Thử lại",
    checking: "Đang kiểm tra…",
    checkConnection: "Kiểm tra kết nối",
    checked: "Đã kiểm tra kết nối gateway",
    checkedSummary: (
      chatgpt: boolean,
      geminiReady: number,
      geminiTotal: number
    ) =>
      `ChatGPT: ${chatgpt ? "kết nối được" : "chưa kết nối được"}. Gemini: ${geminiReady}/${geminiTotal} tài khoản sẵn sàng.`,
    risk: {
      title: "Rủi ro khi dùng tài khoản web",
      items: [
        "Đây là cách dùng không chính thức, trái điều khoản của OpenAI và Google. Tài khoản có thể bị khóa.",
        "Dùng tài khoản riêng cho việc tạo ảnh, không dùng tài khoản chính của bạn.",
        "Tắt Memory (ChatGPT) và Gemini Apps Activity để ảnh không lưu vào lịch sử.",
        "Token và cookie chỉ nằm trong gateway. Ứng dụng không lưu và không ghi log chúng.",
      ],
      accept: "Tôi đã đọc và chấp nhận rủi ro",
    },
    reauthTitle: "Xác nhận bằng mật khẩu của bạn",
    reauthHint: "Thao tác nhạy cảm: cần mật khẩu (và mã 2FA nếu đã bật).",
    techDetails: "Chi tiết kỹ thuật",
    techDetailsHint: "Dành cho người cài đặt máy chủ.",
    accountCount: (n: number) => `${n} tài khoản`,
    docsHint: "Hướng dẫn: docs/tai-khoan-ai.md",
  },

  connection: {
    ok: "Đã kết nối",
    down: "Mất kết nối",
    notConfigured: "Chưa cấu hình",
    fake: "Giả lập",
  },

  chatgpt: {
    title: "ChatGPT",
    /** short line in the panel header strip (2 lines max on a phone) */
    hint: "Mỗi ảnh tự dùng 1 tài khoản còn lượt. Tắt tài khoản để ngừng dùng.",
    listLabel: "Tài khoản ChatGPT",
    downTitle: "Chưa kết nối được ChatGPT",
    downPlain:
      "Dịch vụ ChatGPT trên máy chủ đang tắt hoặc gặp lỗi. Bấm Thử lại, nếu vẫn lỗi thì nhờ người cài đặt kiểm tra giúp bạn. Tài khoản đã có vẫn hiện bên dưới nhưng chưa cập nhật.",
    downHelp:
      "Kiểm tra container chatgpt-gateway đang chạy (docker compose ps) và CHATGPT_GATEWAY_AUTH_KEY giống khóa của gateway, rồi bấm Thử lại.",
    notConfiguredTitle: "Chưa bật ChatGPT",
    notConfiguredPlain: "Nhờ người cài đặt bật giúp bạn.",
    notConfiguredHelp:
      "Đặt CHATGPT_GATEWAY_AUTH_KEY (>= 32 ký tự, giống khóa của gateway) trong .env, bật profile chatgpt-gateway rồi khởi động lại.",
    hideChats: "Ảnh không lưu lịch sử ChatGPT",
    hideChatsHint:
      "Sau khi tạo ảnh xong, gateway ẩn cuộc trò chuyện khỏi lịch sử ChatGPT. Nên bật.",
    hideChatsPending:
      "Gateway chưa áp dụng cài đặt này. Hệ thống sẽ áp dụng lại khi kết nối được.",
    hideChatsSaved: (on: boolean) =>
      on ? "Đã bật: ảnh không lưu lịch sử ChatGPT" : "Đã tắt ẩn chat ảnh",
    hideChatsSavedOffline:
      "Đã lưu. Gateway chưa kết nối được, cài đặt sẽ được áp dụng khi gateway chạy lại.",
    autoRenew: "Tự gia hạn",
    expiresAt: (d: string) => `Hết hạn ${d}`,
    expired: "Token đã hết hạn",
    noAutoRenew: "Không tự gia hạn",
    quotaLeft: (n: number) => `Còn ${n} lượt ảnh`,
    quotaExhausted: "Hết lượt ảnh",
    quotaResetAt: (time: string) => `Hết lượt ảnh, cấp lại lúc ${time}`,
    quotaUnlimited: "Không giới hạn lượt ảnh",
    quotaUnknown: "Chưa rõ hạn mức ảnh",
    renew: "Gia hạn ngay",
    renewing: "Đang gia hạn…",
    renewed: (d: string | null) =>
      d ? `Đã gia hạn, token mới hết hạn ${d}` : "Đã gửi lệnh gia hạn",
    renewPending: "Gateway đang gia hạn, kiểm tra lại sau ít phút.",
    deleteTitle: "Xoá tài khoản ChatGPT?",
    deleteDescription: (label: string) =>
      `Gỡ "${label}" khỏi gateway. Ảnh đã tạo vẫn giữ nguyên. Muốn dùng lại phải thêm lại tài khoản. Nhập mật khẩu của bạn để xác nhận.`,
    deleted: "Đã xoá tài khoản khỏi gateway",
    deletePending: "Gateway đang xoá tài khoản, kiểm tra lại sau ít phút.",
  },

  gemini: {
    title: "Gemini",
    /** short line in the panel header strip */
    hint: "Mỗi thẻ là 1 tài khoản Google, thêm bằng cookie.",
    listLabel: "Tài khoản Gemini",
    downTitle: "Chưa kết nối được Gemini",
    downPlain:
      "Dịch vụ Gemini trên máy chủ đang tắt hoặc gặp lỗi. Bấm Thử lại, nếu vẫn lỗi thì nhờ người cài đặt kiểm tra giúp bạn. Tài khoản đã có vẫn hiện bên dưới nhưng chưa cập nhật.",
    downHelp:
      "Kiểm tra container gemini-gateway đang chạy (docker compose ps), GEMINI_GATEWAYS đúng địa chỉ và GEMINI_GATEWAY_ADMIN_PASSWORD giống mật khẩu quản trị của gateway, rồi bấm Thử lại.",
    notConfiguredTitle: "Chưa bật Gemini",
    notConfiguredPlain: "Nhờ người cài đặt bật giúp bạn.",
    notConfiguredHelp:
      "Đặt GEMINI_GATEWAY_API_KEY (giống API_KEYS của gateway) và GEMINI_GATEWAY_ADMIN_PASSWORD trong .env, bật profile gemini-gateway rồi khởi động lại.",
    readyCount: (ready: number, total: number) => `${ready}/${total} sẵn sàng`,
    connected: "Đã kết nối",
    starting: "Đang kết nối…",
    notReady: "Chưa sẵn sàng",
    cookieHint: (hint: string) => `Cookie ${hint}`,
    updateCookie: "Đổi cookie",
    reconnect: "Kết nối lại",
    reconnecting: "Đang kết nối lại…",
    reconnected: "Gemini đã kết nối lại",
    addTitle: "Thêm tài khoản Gemini",
    addDescription:
      "Dán cookie của 1 tài khoản Google đã đăng nhập Gemini. Cookie chỉ lưu trong gateway, ứng dụng không giữ.",
    updateTitle: "Đổi cookie Gemini",
    updateDescription: (name: string) =>
      `Dán cookie mới của tài khoản "${name}". Cookie cũ vẫn dùng nếu cookie mới không hợp lệ.`,
    cookieSteps: [
      "Mở gemini.google.com (nên dùng Firefox: cookie Chrome hay hết hạn sau vài giờ), đăng nhập đúng tài khoản Google cần thêm và gõ thử 1 câu.",
      "Nhấn F12, chọn tab Network (Mạng) rồi nhấn F5 để tải lại trang.",
      "Bấm request đầu tiên tên app, xem mục Request Headers (Tiêu đề yêu cầu), tìm dòng Cookie.",
      "Chuột phải vào dòng Cookie, chọn Copy Value (Sao chép giá trị) rồi dán vào ô bên dưới.",
    ],
    cookieStepsAlt:
      "Lấy xong thì đóng tab, không bấm Đăng xuất: đăng xuất làm cookie hết hiệu lực ngay. Dán bản xuất JSON của tiện ích Cookie-Editor cũng được.",
    openGemini: "Mở Gemini",
    label: "Tên gọi",
    labelPlaceholder: "Ví dụ: Gemini shop 1",
    labelHint: "Bỏ trống để tự đặt tên.",
    cookies: "Dòng Cookie",
    cookiesHint:
      "Cả dòng dạng SID=...; HSID=...; __Secure-1PSID=...; ... Giá trị được ẩn khi gõ.",
    addSubmit: "Thêm tài khoản",
    saveCookie: "Lưu và kết nối",
    savingCookie: "Đang kết nối Gemini…",
    added: (label: string) => `Đã thêm "${label}" và kết nối được Gemini`,
    cookieSaved: "Gemini đã nhận cookie mới và kết nối được",
    deleteTitle: "Xoá tài khoản Gemini?",
    deleteDescription: (label: string) =>
      `Gỡ "${label}" khỏi gateway (cookie bị xoá). Ảnh đã tạo vẫn giữ nguyên. Muốn dùng lại phải dán cookie lại. Nhập mật khẩu của bạn để xác nhận.`,
    deleted: "Đã xoá tài khoản Gemini khỏi gateway",
  },

  /** "Thêm kết nối": choose ChatGPT or Gemini first */
  connect: {
    button: "Thêm kết nối",
    title: "Thêm kết nối AI",
    description:
      "Chọn loại tài khoản. Có thể thêm nhiều kết nối: khi 1 kết nối lỗi hoặc hết lượt, ảnh tự chạy bằng kết nối còn lại.",
    chatgpt: "ChatGPT",
    chatgptHint: "Đăng nhập OpenAI hoặc dán access token.",
    gemini: "Gemini",
    geminiHint: "Dán cookie của tài khoản Google.",
    unavailable: "Gateway chưa chạy trên máy chủ, vẫn có thể thêm",
    unavailableDown: "Gateway đang mất kết nối, vẫn có thể thử",
    /** shown inside the add dialog when the gateway is off / down (the dialog stays usable) */
    warnOff: (name: string, cmd: string) =>
      `Gateway ${name} chưa chạy trên máy chủ nên lúc này lưu sẽ chưa thành công. Nhờ người cài đặt bật bằng lệnh: sudo gen-image gateway enable ${cmd}`,
    warnDown: (name: string) =>
      `Chưa kết nối được tới gateway ${name}. Bạn vẫn có thể thử; nếu báo lỗi, đợi vài phút rồi thử lại.`,
    emptyTitle: "Chưa có kết nối AI nào",
    emptyDescription:
      "Thêm ít nhất 1 tài khoản ChatGPT hoặc Gemini để tạo ảnh. Nên thêm vài kết nối: khi 1 kết nối lỗi hoặc hết lượt, hệ thống tự chuyển sang kết nối còn lại.",
    failoverNote:
      "Mỗi ảnh tự chọn 1 kết nối đang sẵn sàng. Kết nối nào lỗi hoặc hết lượt thì ảnh tự chuyển sang kết nối còn lại.",
  },

  card: {
    disabled: "Đang tắt",
    enabled: "Dùng tài khoản này",
    enabledOn: (label: string) => `Đã bật "${label}"`,
    enabledOff: (label: string) => `Đã tắt "${label}"`,
    imagesToday: (n: number) => `${n} ảnh hôm nay`,
    limitedUntil: (time: string) => `Hết lượt đến ${time}`,
    model: (m: string) => `Model: ${m}`,
    modelDefault: "Model mặc định của gateway",
    priority: (n: number) => `Thứ tự ưu tiên: ${n} (số nhỏ dùng trước)`,
    lastError: "Lỗi gần nhất",
    actions: "Thao tác khác",
    edit: "Sửa tên, model, thứ tự ưu tiên",
    delete: "Xoá khỏi gateway",
    checkedAt: (time: string) => `Kiểm tra lúc ${time}`,
  },

  edit: {
    title: "Sửa tài khoản",
    description: "Tên gọi, model dùng để tạo ảnh và thứ tự ưu tiên.",
    label: "Tên gọi",
    model: "Model tạo ảnh",
    modelDefault: "Mặc định của gateway",
    modelHintChatgpt: "gpt-image-2 là model ảnh của ChatGPT web.",
    modelHintGemini:
      "Gemini tạo ảnh bằng model chữ (gemini-flash, gemini-pro). Pro thường đẹp hơn nhưng chậm hơn.",
    priority: "Thứ tự ưu tiên",
    priorityHint: "Số nhỏ được dùng trước (0-999).",
    save: "Lưu",
    saving: "Đang lưu…",
    saved: "Đã lưu tài khoản",
  },

  add: {
    title: "Thêm tài khoản ChatGPT",
    description:
      "Tài khoản được lưu trong gateway ChatGPT. Ứng dụng chỉ giữ mã tham chiếu.",
    methodLabel: "Cách thêm",
    methodOauth: "Đăng nhập OpenAI",
    methodToken: "Dán access token",
    oauthRecommended: "Khuyên dùng: tài khoản tự gia hạn, không phải dán lại.",
    oauthStart: "Tạo lại link đăng nhập",
    oauthStarting: "Đang tạo link đăng nhập…",
    oauthOpen: "Mở trang đăng nhập OpenAI",
    oauthExpires: (time: string) => `Link dùng được tới ${time} (10 phút).`,
    oauthSteps: [
      "Bấm Mở trang đăng nhập OpenAI, đăng nhập tài khoản ChatGPT riêng.",
      "Xong, trình duyệt chuyển tới trang platform.openai.com (có thể báo lỗi, không sao).",
      "Copy nguyên địa chỉ trên thanh trình duyệt rồi dán vào ô dưới.",
    ],
    oauthRestart: "Tạo link mới",
    fakeOauthNote:
      "Chế độ giả lập: không cần đăng nhập OpenAI. Bấm nút dưới để điền link thử rồi thêm tài khoản.",
    fakeOauthFill: "Điền link thử",
    callback: "Địa chỉ trang sau khi đăng nhập",
    callbackPlaceholder: "https://platform.openai.com/auth/callback?code=…",
    tokenSteps: [
      "Đăng nhập chatgpt.com bằng tài khoản riêng.",
      "Mở chatgpt.com/api/auth/session, copy giá trị accessToken (chuỗi bắt đầu bằng eyJ).",
    ],
    tokenOpen: "Mở trang lấy token",
    token: "Access token",
    tokenWarning:
      "Token dán tay không tự gia hạn (thường hết hạn sau khoảng 10 ngày). Hết hạn thì phải dán token mới.",
    submit: "Thêm tài khoản",
    submitting: "Đang thêm…",
    added: "Đã thêm tài khoản ChatGPT",
    addedManual: (d: string | null) =>
      d
        ? `Đã thêm tài khoản. Token hết hạn ${d}.`
        : "Đã thêm tài khoản ChatGPT",
  },

  loadingLabel: "Đang tải tài khoản AI",
} as const
