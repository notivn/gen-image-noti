# ChatGPT web gateway (fork chatgpt2api)

> Dành cho: agent code `gateway/chatgpt/` và client TS `src/server/gateways/chatgpt.ts`.
> Mã thật nằm ở `gateway/chatgpt/` (xem `UPSTREAM.md`), `src/server/gateways/`. Upstream:
> `yukkcat/chatgpt2api` commit `9d3e6fc4` (VERSION **3.2.2**), AGPL-3.0.
> Khi sửa: đọc mã thật trong repo này. Không dùng wrapper riêng / AccountGate: dùng nguyên chatgpt2api.

## Tóm tắt

- chatgpt2api là gateway **đầy đủ**: tự quản lý pool tài khoản ChatGPT (OAuth có refresh token, tự gia
  hạn), chọn tài khoản, anti-bot (PoW, Turnstile), console quản trị Vue, API chuẩn OpenAI gồm
  **`/v1/images/generations` và `/v1/images/edits`** (multipart, nhận ảnh tham chiếu + `mask`).
- Không viết wrapper, không AccountGate tự chế. App gọi thẳng `/v1/images/edits` với `n=1`.
- Chat ẩn: bật cờ có sẵn `image_remove_conversation_after_result` (ẩn cuộc trò chuyện ảnh sau khi xong).
  Các patch sâu hơn là bước sau, chỉ làm khi đã kiểm trên tài khoản thật.

## Cấu trúc vendor

```
gateway/chatgpt/
├─ upstream/            # bản SAO PRISTINE chatgpt2api - KHÔNG BAO GIỜ sửa tay
├─ i18n/                # vietnamize.py + backend-zh-vi.json + console-zh-vi.json (Việt hóa lúc build)
├─ patches/             # (sau) *.patch của dự án, áp lúc build
├─ Dockerfile           # multi-stage: web-i18n (python) -> web-build (node) -> image-upscale -> app (python+uv)
└─ UPSTREAM.md          # repo + commit + VERSION + ngày + danh sách patch + quy trình sync
```

- Dockerfile pin `python:3.13.16-slim`, `node:22.23.4-*`; Việt hóa ~94% console + chuỗi lỗi backend an
  toàn.
- Sync upstream: thay **cả** `upstream/` (bỏ `.git`, `node_modules`), cập nhật `UPSTREAM.md`, áp lại
  `patches/`, mở rộng từ điển i18n, build lại. Không merge tay.
- Từ điển i18n chỉ chứa chuỗi **hiển thị**: chuỗi Trung dùng làm giá trị so sánh (enum) bị loại, dịch mù
  sẽ vỡ logic.
- Thư mục này không lint/typecheck theo chuẩn TS của app; bộ quét em dash chỉ soi `src/`, `docs/`.

## Docker Compose

- Service `chatgpt-gateway`, `build: ./gateway/chatgpt`, profile `chatgpt-gateway`, network `ai`.
- Container nghe cổng **80**. App gọi `http://chatgpt-gateway:80`. Cổng host chỉ để quản trị qua SSH
  tunnel: `127.0.0.1:${CHATGPT_GATEWAY_HOST_PORT:-33343}:80` (không dùng 33333 để không đụng dịch vụ khác
  trên cùng VPS).
- Env: `CHATGPT2API_AUTH_KEY: ${CHATGPT_GATEWAY_AUTH_KEY:-}` (**`:-`, không `:?`**, bẫy nội suy compose;
  chatgpt2api tự từ chối khởi động khi key rỗng = fail-closed), `CHATGPT2API_BASE_URL`,
  `DATABASE_URL=sqlite:////app/data/chatgpt2api.db`, `CHATGPT2API_THREAD_TOKENS=120`, `TZ`.
- **Chỉ mount `chatgpt_gateway_data:/app/data`**. Không mount volume lên `/app` (che mã nguồn image, nâng
  bản không có tác dụng).
- `mem_limit: 2G` bắt buộc (rò RAM khi tạo ảnh, issue #22 upstream).
- Rollback khẩn: `image: ghcr.io/yukkcat/chatgpt2api:v3.2.2`, bỏ `build:` (dữ liệu tài khoản giữ nguyên).

## Tạo ảnh (`src/server/gateways/chatgpt.ts`)

- `POST /v1/images/edits`, `Authorization: Bearer ${CHATGPT_GATEWAY_AUTH_KEY}`, multipart:
  `prompt`, `model` (mặc định `gpt-image-2`, admin đổi được), `n=1`, `response_format=b64_json`,
  `image[]` (1-3 ảnh tham chiếu), `mask` (tùy chọn, PNG cùng kích thước ảnh 1, dùng cho bút tô).
  Không có ảnh tham chiếu thì `POST /v1/images/generations` (JSON).
- Tên field ảnh upstream nhận: `image`, `image[]`, `images`, `images[]`, `image_url`; mask: `mask`, `mask[]`.
- **Không gửi `size`**: chatgpt2api không có size thật, nó chỉ nhồi một câu gợi ý kích thước
  vào prompt. App tự thêm câu tiếng Anh cuối prompt: `Output aspect ratio 4:5 (portrait).`
- Upstream gửi tiếng Trung lên ChatGPT (`OAI-Language`/`Accept-Language` zh-CN, vân tay `language-zh-CN`,
  câu gợi ý `输出图片质量为 auto。` cuối prompt), nên ChatGPT đặt tên chat và báo "ảnh đã xong" bằng tiếng Trung
  (thấy trên tài khoản thật 2026-12-09). `patches/english-locale.patch` đổi hết sang en-US / tiếng Anh
  (`Output image quality: auto.`).
- Timeout app 240s (một ảnh mất 60-120s; hạn nội bộ upstream ~170s). Worker gọi nội bộ nên không lo
  trần 100s của Cloudflare (gọi từ request web thì phải bơm heartbeat; ta không cần).
- Response `{created, data:[{b64_json}]}`; ảnh giữ nguyên metadata C2PA của OpenAI. **Không** xử lý
  metadata ở gateway, mọi xử lý ở pipeline Node (`image-pipeline.md`).
- Lỗi: body `{"detail":{"error": "..."}}`, chuỗi thường là **tiếng Trung**. `translateGatewayError`
  (`src/server/gateways/gateway-zh.ts`): chỉ khớp mẫu tiếng Trung (+ code `invalid_api_key`), Hán tự lạ → câu
  chung tiếng Việt, không để chữ Hán lọt UI. Ánh xạ mã dự án theo HTTP status + mẫu:
  401 với key app → `GATEWAY_UNAVAILABLE` (502, lỗi cấu hình); hết tài khoản / quota → `usage_limit`;
  từ chối nội dung / chỉ trả chữ → `no_image`; timeout → `timeout`; còn lại → `internal`.

## Chat ẩn danh / không rác lịch sử

- Đường **chữ** của upstream đã hardcode `history_and_training_disabled: true`; đường **ảnh** thì không.
- Có sẵn cờ `image_remove_conversation_after_result` (mặc định `false`): bật thì sau khi ảnh **thành
  công** gateway gọi `PATCH /backend-api/conversation/{id} {"is_visible": false}` (ẩn khỏi lịch sử).
- **MVP (không sửa upstream):** app đặt cờ này = `true` lúc khởi động worker và trong trang Tài khoản AI,
  qua `PATCH /api/settings` (Bearer auth key). Bất biến (có test khóa): `GET /api/settings` lấy
  `revision` trước; body **chỉ** gồm `revision` + đúng cờ (gateway `exclude_unset`, không reset field
  khác); 409 lệch revision → lấy lại và thử 1 lần.
- **Patch sau khi kiểm tài khoản thật** (`patches/`, áp ở anchor "PHASE 2/3" trong Dockerfile):
  1. `image-history-disabled.patch`: thêm `history_and_training_disabled: true` vào payload ảnh
     (`services/openai_backend_api.py`, các khối `conversation_mode` của đường ảnh). Kiểm: còn poll/tải
     ảnh được không.
  2. `image-hide-on-failure.patch`: ẩn cả cuộc trò chuyện **thất bại** (upstream chỉ ẩn khi thành công,
     `_cleanup_image_conversations_after_success` trong `services/protocol/conversation.py`).
  3. (Đã làm bằng `english-locale.patch`: câu gợi ý prompt và ngôn ngữ gửi lên ChatGPT là tiếng Anh.)

## Quản lý tài khoản ChatGPT trong app (`src/server/gateways/admin/`)

Gateway tự giữ token; app không bao giờ lưu token. Các route gateway (Bearer auth key):

| Việc                           | Gateway                                                              | Ghi chú                                                                                                                                                                                                                                                                    |
| ------------------------------ | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Danh sách                      | `GET /api/accounts?page_size=500`                                    | `{items,total,...}`; row có `access_token_expires_at`, `refresh_token_status` (valid/missing/invalid), không có token                                                                                                                                                      |
| Đăng nhập OpenAI (khuyên dùng) | `POST /api/accounts/oauth/start` → `POST /api/accounts/oauth/finish` | có refresh token → **tự gia hạn**. Callback chỉ nhận `https://platform.openai.com/auth/callback?...` hoặc code trần; gửi lại bản dựng chỉ có `code` + `state`; `authorize_url` phải https `auth.openai.com`. Sau finish gọi `POST /api/accounts/sync` để lấy gói + hạn mức |
| Dán access token               | `POST /api/accounts {tokens:[access_token]}`                         | lấy từ `chatgpt.com/api/auth/session`; **không** có refresh token → hết hạn là chết. Kiểm dạng JWT + `exp` trước khi gửi                                                                                                                                                   |
| Xóa / gia hạn                  | `DELETE /api/accounts`, `POST /api/accounts/refresh-access-token`    | chạy nền, trả `progress_id` → hỏi `GET /api/accounts/operations/{id}` tới `done` (chờ 10-30s, quá thì báo "đang xử lý")                                                                                                                                                    |

- Id tài khoản `acct_` + 24 hex; app lưu id này làm `gateway_ref`, kiểm định dạng trước khi đặt vào path.
- Chuẩn hóa tại biên: ép từng trường về kiểu nguyên thủy, field lạ (kể cả `access_token`) không bao giờ lọt;
  email luôn che (`a***@example.com`); `redactSecrets` (JWT/base64 dài) trên mọi thông điệp lỗi.
- Activity log `ai_account.add` (meta: method oauth|access_token, autoRenew, expiresAt) và
  `ai_account.delete`. Không token, không callback trong log.
- Gateway sập → trang vẫn hiện (try/catch), Callout + nút Thử lại, nút thêm tắt.
- Thao tác thêm tài khoản cần xác thực lại (password + TOTP) và tích ô xác nhận rủi ro.

## Rủi ro (hiện trong UI khi thêm tài khoản)

- Dùng tài khoản web không chính thức, trái điều khoản OpenAI, có thể bị khóa. Dùng tài khoản riêng.
- Anti-bot bám upstream: OpenAI đổi challenge là gãy tới khi upstream vá. Throughput ảnh thấp (~1-3 ảnh
  cùng lúc mỗi tài khoản).

## Cần kiểm trên tài khoản thật

- [ ] `/v1/images/edits` với 3 ảnh tham chiếu + mask: giữ đúng sản phẩm không.
- [ ] `image_remove_conversation_after_result=true`: cuộc trò chuyện biến mất khỏi lịch sử chatgpt.com.
- [ ] Patch `history_and_training_disabled` trên đường ảnh: còn poll/tải ảnh được không.
- [ ] Hạn mức ảnh theo gói (Free / Plus / Pro), thời gian trung bình 1 ảnh.
