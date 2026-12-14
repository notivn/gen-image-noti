# Gemini web gateway

> Dành cho: agent code `gateway/gemini/` (Python, AGPL) và client TS `src/server/gateways/gemini.ts`.
> Mã thật nằm ở `gateway/gemini/` (xem `UPSTREAM.md`, `NOTICE`); thư viện `gemini-webapi==2.1.1`
> (HanaokaYuzu, AGPL-3.0). Khi sửa: đọc mã thật trong repo này, không chép từ trí nhớ.

## Tóm tắt

- Gateway là **FastAPI nói chuẩn OpenAI** bọc `gemini_webapi`: `/v1/chat/completions`, `/v1/models`,
  `/v1/images/generations` (đã có), WebUI quản trị `/admin`, API quản trị `/admin/api/*`, API cho
  extension `/api/extension/*`, `/health`, `/files/{name}`.
- **1 container, nhiều tài khoản Google** (từ 2026-12-10): admin dán cookie từng tài khoản trên app,
  gateway giữ danh sách tài khoản (`app/accounts.py`), worker chọn tài khoản cho mỗi ảnh bằng header
  `X-Gemini-Account`. Mô hình cũ "1 container = 1 tài khoản" (`gemini-gateway-N`) đã được thay, xem mục
  "Nhiều tài khoản trong một gateway" bên dưới.
- Thiếu đúng 1 thứ dự án cần: **tạo ảnh có ảnh tham chiếu** (`/v1/images/generations` chỉ nhận chữ).
  Ta thêm route `POST /v1/images/edits` (patch nhỏ, xem dưới). Mọi thứ khác dùng nguyên.

## Vendor vào repo này

```
gateway/gemini/
├─ app/                 # FastAPI app (mã gateway gốc + các GEN-IMAGE PATCH)
├─ Dockerfile           # python:3.12.15-slim (pin bản vá), HEALTHCHECK /health
├─ requirements.txt     # pin chặt: gemini-webapi==2.1.1, curl-cffi==0.16.2 (+ python-multipart, xem dưới)
├─ .env.example
├─ LICENSE              # AGPL-3.0
├─ NOTICE               # nguồn, commit, ngày
├─ UPSTREAM.md          # repo nguồn + commit + danh sách GEN-IMAGE PATCH
└─ tests/               # pytest cho phần ta thêm (fake GeminiClient), chạy ở stage `test`
```

- Không chép `test_client.py`, `DEPLOY.md`, Caddy riêng của gateway (stack này có Caddy chung).
- Mọi chỗ sửa mã gateway gốc: `# GEN-IMAGE PATCH (YYYY-MM-DD): lý do` + 1 dòng trong `UPSTREAM.md`.
- Giữ patch nhỏ để dễ đối chiếu và áp lại.

## Những gì có sẵn và phải giữ đúng (đọc mã `app/providers/gemini.py`)

- `GeminiClient(1psid, 1psidts, proxy).init(timeout=REQUEST_TIMEOUT (300), auto_close=False,
auto_refresh=True, watchdog_timeout=GEMINI_WATCHDOG_TIMEOUT (120))`. **Giữ 120**: lượt nào Gemini báo
  thinking/queueing đã được hưởng trọn 300s; nâng chỉ làm lượt hỏng treo lâu hơn.
- **Tạo ảnh = model text + prompt có động từ "generate"**: gateway tự thêm tiền tố
  `IMAGE_PROMPT_PREFIX = "Generate an image. "`. Bỏ tiền tố là Gemini đi lấy ảnh web (ảnh của người khác).
  Không có model ảnh riêng trong `list_models()` (`gemini-pro`, `gemini-flash`, `gemini-flash-lite`).
- **Chỉ nhận `candidates[chosen].generated_images`**, bỏ `web_images` (`.images` trộn cả hai).
- Ảnh lưu bằng `image.save(path=tmp, filename="gen-<i>")` **không đuôi** (thư viện tự đặt đuôi theo
  content-type; ép `.png` từng làm JPEG bị phục vụ sai MIME), mặc định `full_size=True`, đọc bytes rồi xóa
  thư mục tạm.
- Kích thước: Gemini web không có tham số size. `_size_hint("1080x1350")` đổi pixel ra **tỉ lệ**
  (`Aspect ratio: 4:5 (portrait)...`) vì Gemini hiểu tỉ lệ tốt hơn pixel. App gửi `size` dạng `WxH`.
- Chat tạm thời: `temporary=settings.gemini_image_temporary` (env `GEMINI_IMAGE_TEMPORARY`, mặc định
  `true`). **Chưa kiểm bằng cookie thật** là Gemini có cho sinh ảnh trong chat tạm không.
- `n` bị kẹp 1..4, song song tối đa `GEMINI_IMAGE_CONCURRENCY` (2). Dự án **luôn gọi n=1**.
- Lỗi (`to_http_error`): `AuthError` hoặc `UNAUTHENTICATED` → 401; `UsageLimitExceededError`,
  `TemporarilyBlockedError` → 429; timeout → 504; `GeminiError/APIError` khác → 502; chưa có client → 503;
  không ra ảnh → 502 "Gemini không trả về ảnh sinh nào...". `detail` là câu tiếng Việt.
- Cookie: CẢ DÒNG Cookie của gemini.google.com (từ ~2026-11-19 Google không còn nhận riêng `__Secure-1PSID` + `__Secure-1PSIDTS`, xem HanaokaYuzu/Gemini-API#381); gateway giữ mọi cookie google.com, `OSID`/`__Secure-OSID` ở `gemini.google.com`; vá thư viện trong `app/webapi_patches.py`; cache xoay vòng ở `GEMINI_COOKIE_PATH`
  (`/app/data/cookies`). Khuyên Firefox (Chromium có DBSC làm cookie chết sau vài giờ).
- Cookie vào gateway bằng 1 trong 3 cách: env lúc khởi động; `POST /admin/api/cookies` (admin);
  extension trình duyệt "Noti Gemini Sync" đẩy lên `POST /api/extension/cookies`
  (header `X-Extension-Token`, chỉ qua HTTPS). Gateway tự kết nối lại, không cần restart.
- Bảo mật đã chốt: không log giá trị cookie; phiên admin TTL 12h, trần 500; extension chỉ
  HTTPS. Rủi ro còn lại: container chạy root, `data/config.json` giữ mật khẩu/cookie dạng thường,
  CORS `*`. **Ở dự án này bắt buộc đặt `API_KEYS`** (không để `/v1` mở trong mạng nội bộ).

## Patch của dự án: `POST /v1/images/edits` (tạo ảnh có ảnh tham chiếu)

Cùng hình dạng với route cùng tên của chatgpt2api để client TS dùng chung 1 hàm.

Request `multipart/form-data`:

| Field               | Ghi chú                                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------ |
| `image` / `image[]` | 1-3 file png/jpeg/webp, mỗi file <= 10 MB. **Đoán định dạng bằng magic bytes**, không tin content-type |
| `prompt`            | prompt đã ghép đủ (gateway vẫn tự thêm "Generate an image. ")                                          |
| `model`             | `gemini-pro` / `gemini-flash`...; bỏ trống = mặc định gateway                                          |
| `n`                 | luôn `1` từ app (route vẫn kẹp 1..4)                                                                   |
| `size`              | `WxH` hoặc `auto`                                                                                      |
| `response_format`   | `b64_json` (mặc định)                                                                                  |
| `mask`              | bỏ qua (Gemini web không có mask; app gửi ảnh highlight thay thế)                                      |

Xử lý:

1. Ghi từng ảnh vào thư mục tạm riêng của request **với đuôi thật** (`.png/.jpg/.webp`). Bẫy: đưa `bytes`
   cho thư viện thì nó đặt tên `.txt`, MIME `text/plain`, Gemini không xem là ảnh.
2. Tách `_generate_one_image(prompt, model)` thành `_generate_one_image(prompt, model, files=None)` và
   truyền `files=[...]` vào `client.generate_content(...)`. Giữ nguyên phần lọc `generated_images`.
3. Nếu chạy **không** tạm thời (`GEMINI_IMAGE_TEMPORARY=false`) và `GEMINI_IMAGE_DELETE_CHAT=true`
   (mặc định): `await client.delete_chat(cid)` trong `finally`, bỏ qua lỗi (có sẵn trong
   `gemini_webapi` 2.1.1, `components/chat_mixin.py`).
4. Xóa thư mục tạm trong `finally`.
5. Không ra ảnh → trả **422** (thay cho 502) để app phân biệt `no_image` với lỗi upstream. Áp cùng
   đổi này cho `/v1/images/generations`.
6. Response giống `/v1/images/generations`: `{created, data:[{b64_json}]}`.

Cần thêm dependency `python-multipart` (FastAPI đọc form), pin bản chính xác. Ghi lý do trong commit.

Test (pytest, monkeypatch `GeminiClient`): file có đuôi đúng được truyền vào; magic bytes sai → 400;
quá 3 ảnh hoặc quá 10 MB → 400/413; `generated_images` rỗng → 422; `web_images` bị bỏ qua; thư mục tạm bị
xóa cả khi lỗi; thiếu/sai Bearer → 401.

### Đã làm (2026-12-09, xem `gateway/gemini/UPSTREAM.md`)

- `/v1/images/edits` như trên. 422 cả khi không có candidate. Kiểm tra đầu vào chạy trước kiểm sẵn sàng.
- Đăng ký MIME `.webp` (Python 3.12 slim không biết, thư viện đoán MIME theo tên file).
- Không có `__Secure-1PSID` thì không tạo client (gemini-webapi tự rơi về phiên khách) → 503.
- `cid` để `delete_chat` = `ModelOutput.metadata[0]`; nếu `generate_content` ném lỗi thì không có cid.
- Env `API_KEYS` luôn hợp lệ (cộng với key trong `config.json`); env `ADMIN_EMAIL/ADMIN_PASSWORD` ghi đè
  `config.json` mỗi lần khởi động (đổi mật khẩu trong WebUI sẽ mất khi restart); mật khẩu admin rỗng →
  login 503.
- Image chạy user không root (uid 10001), rootfs read-only + tmpfs `/tmp`, cài từ `requirements.lock` có hash.
- 401 có 2 nghĩa: `detail` = "Invalid API key" (key app sai → `GATEWAY_UNAVAILABLE`) hoặc lỗi cookie
  (→ `auth_failed`).

## App gọi gateway thế nào (`src/server/gateways/gemini.ts`)

- URL nội bộ: `GEMINI_GATEWAY_URL=http://gemini-gateway:22222` (một gateway cho mọi tài khoản; chọn tài
  khoản bằng header `X-Gemini-Account`, xem mục "Nhiều tài khoản trong một gateway"). Bearer
  `GEMINI_GATEWAY_API_KEY` (= `API_KEYS` của gateway).
- Tạo ảnh: `POST /v1/images/edits` (có ảnh tham chiếu) hoặc `/v1/images/generations`, `n=1`, timeout
  **360s** (worker gọi, không qua Cloudflare nên không lo trần 100s).
- Trạng thái: `GET /health` (không cần key) trả client sẵn sàng + model + số tài khoản (`accounts`).
- Quản trị (thêm/đổi cookie, kết nối lại, token extension): gọi `/admin/api/*` bằng cách đăng nhập ngầm
  `POST /admin/api/login` với `GEMINI_GATEWAY_ADMIN_EMAIL/PASSWORD` (env, server-only) và **luôn
  `logout` trong `finally`** (không logout là token tích lũy trong RAM gateway).
- **Chuẩn hóa tại biên**: mọi giá trị gateway trả về ép thành kiểu nguyên thủy trước khi ra khỏi module
  (`last_sync` thật là object `{at,result,source}`, từng làm vỡ trang React).
- Gateway trả 401/403 cho app → app báo **502 `GATEWAY_UNAVAILABLE`**, không trả 401 (UI sẽ tưởng
  người dùng mất phiên).
- Ánh xạ lỗi: 401 → `auth_failed`; 429 → `usage_limit`; 504 → `timeout`; 422 → `no_image`;
  503 → `busy`; 502/khác → `internal` (retry theo `architecture.md`).

## Docker Compose

- Service `gemini-gateway`, `build: ./gateway/gemini`, profile `gemini-gateway`, network nội bộ `ai`
  (chỉ web + worker), volume `gemini_gateway_data:/app/data`, `mem_limit` 512M, `no-new-privileges`.
- Env: `ADMIN_EMAIL`, `ADMIN_PASSWORD` (map từ `GEMINI_GATEWAY_ADMIN_PASSWORD`), `API_KEYS`
  (map từ `GEMINI_GATEWAY_API_KEY`), `DEFAULT_MODEL`, `PUBLIC_BASE_URL`, `GEMINI_IMAGE_CONCURRENCY=1`,
  `GEMINI_WATCHDOG_TIMEOUT=120`, `GEMINI_IMAGE_TEMPORARY=true`, `GEMINI_IMAGE_DELETE_CHAT=true`,
  `DATABASE_ENABLED=false`.
- **Dùng `${VAR:-}` thay cho `${VAR:?}`** với biến của service nằm sau profile: compose nội suy biến
  toàn file trước khi lọc profile, `:?` làm hỏng mọi lệnh compose khi biến trống (lỗi đã gặp thật).
  Tự kiểm thiếu key trong gateway hoặc trong `src/server/env.ts`.
- Cổng host chỉ để debug: `127.0.0.1:${GEMINI_GATEWAY_HOST_PORT:-22242}:22222` (không dùng 22222 để
  không đụng dịch vụ khác nếu chạy cùng VPS).
- Extension cần URL công khai: Caddy chỉ proxy **đúng path** `/api/extension/*` về gateway; app không
  được có route trùng path này. WebUI `/admin` và `/v1` của gateway không ra Internet.

## Nhiều tài khoản trong một gateway (2026-12-10, `gateway/gemini/app/accounts.py`)

Thay mô hình cũ "1 tài khoản Google = 1 container" (`gemini-gateway-N` do updater tạo bằng
`docker-compose.gemini.yml`, hoặc gateway chạy sẵn khai báo qua `GEMINI_GATEWAYS` / bảng `gemini_gateways`).
Giờ **một** container `gemini-gateway` giữ nhiều tài khoản: admin dán cookie trên app (giống token ChatGPT
vào pool chatgpt2api), worker chọn tài khoản cho từng ảnh và tự chuyển tài khoản khi một tài khoản lỗi.

### API quản trị (`X-Admin-Token` từ `POST /admin/api/login`, như các `/admin/api/*` khác)

`Account` = `{"id": "gacc_<24 hex thường>", "label", "enabled", "ready", "status": "ready" | "starting" |
"error" | "disabled", "last_error": str | null, "psid_hint": "<4 ký tự đầu>…<4 ký tự cuối>",
"has_psidts", "created_at", "updated_at"}` (thời gian ISO 8601 UTC, đuôi `Z`). Không bao giờ có giá trị cookie.

| Route                                            | Body                                                              | Kết quả                                                                                     |
| ------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `GET /admin/api/gemini-accounts`                 |                                                                   | 200 `{"accounts": [Account...]}` theo `created_at`                                          |
| `POST /admin/api/gemini-accounts`                | `{"label"?: <= 80, "cookies": <= 20000 ký tự, "secure_1psidts"?}` | 201 `{"account"}`; nhãn mặc định `Gemini <n>`                                               |
| `PUT /admin/api/gemini-accounts/{id}/cookies`    | `{"cookies", "secure_1psidts"?}`                                  | 200 `{"account"}`                                                                           |
| `PATCH /admin/api/gemini-accounts/{id}`          | `{"label"?, "enabled"?}`                                          | 200 `{"account"}`; bật mà kết nối lỗi vẫn 200, lỗi nằm ở `status`/`last_error`              |
| `DELETE /admin/api/gemini-accounts/{id}`         |                                                                   | 200 `{"ok": true}` (đóng client, xoá bản ghi, xoá cache cookie xoay vòng nếu không ai dùng) |
| `POST /admin/api/gemini-accounts/{id}/reconnect` |                                                                   | 200 `{"account"}` (tài khoản đang tắt: không làm gì)                                        |

Lỗi (`detail` tiếng Việt):

- 400 `Không tìm thấy cookie __Secure-1PSID trong nội dung đã dán.` (cả khi `cookies` rỗng / thiếu). Body
  không phải JSON object, sai kiểu, `label` > 80, `cookies` > 20000 cũng là 400 (tự kiểm tay, **không** dùng
  422 mặc định của FastAPI vì nó trả lại nguyên giá trị đầu vào, tức là cookie).
- 409 `Cookie này đã được thêm (tài khoản <label>).` (PUT: chỉ khi psid thuộc tài khoản **khác**).
- 422 `Cookie không hợp lệ hoặc đã hết hạn. Lấy lại cookie mới từ gemini.google.com (nên dùng Firefox).`
  khi `AuthError`, thông điệp có `UNAUTHENTICATED`, **hoặc** client khởi tạo được nhưng là phiên khách
  (`_cookie_source == "Guest"`) / `account_status == UNAUTHENTICATED`: gemini-webapi 2.1.1 không ném lỗi
  với cookie hỏng mà rơi về các phiên này. Phiên UNAUTHENTICATED do cache cookie cũ (`_cookie_source`
  bắt đầu bằng `Cache`, thư viện tự xoá cache) được thử lại 1 lần.
- 422 `Không kết nối được Gemini bằng cookie này: <lý do ngắn>` cho lỗi khác (timeout khởi tạo
  `GEMINI_ACCOUNT_INIT_TIMEOUT` = 60 giây, mạng, Google chặn hẳn tài khoản...). Lý do đã che cookie, cắt 200 ký tự.
- 404 `Không có tài khoản Gemini '<id>'.`
- Thêm / đổi cookie lỗi: không lưu gì, client mới bị đóng, cookie + client cũ giữ nguyên.

### Dán cookie: 4 dạng (một hàm `parse_cookies`, có test)

Cắt khoảng trắng, bỏ tiền tố `Cookie:`; (a) giá trị trần (không `=`, `;`, xuống dòng, `{`, `[`, dấu cách)
= `__Secure-1PSID`; (b) chuỗi header `a=b; __Secure-1PSID=...; __Secure-1PSIDTS=...` (cả mỗi dòng một cặp);
(c) JSON: mảng `{name, value, domain?}` (cookie-editor) hoặc object tên -> giá trị; (d) cookies.txt kiểu
Netscape (tab, tên cột 6, giá trị cột 7, nhận dòng `#HttpOnly_`). Trùng tên thì cookie của `.google.com`
thắng. `secure_1psidts` gửi riêng (khác rỗng) thắng giá trị trong nội dung dán. Cookie khác bị bỏ qua.

### Tạo ảnh theo tài khoản

- `POST /v1/images/generations` và `/v1/images/edits` (API key như cũ) nhận header
  `X-Gemini-Account: <id>`: tạo bằng client của tài khoản đó, hành vi y như cũ (chat tạm, tiền tố,
  chỉ `generated_images`, 422 không ra ảnh, `delete_chat`, 401 cookie / 429 hạn mức / 504 / 502 / 503).
- id lạ: 404 `{"detail": "Không có tài khoản Gemini '<id>'."}`; tài khoản tắt / đang kết nối / lỗi: 503
  `Tài khoản Gemini '<label>' chưa sẵn sàng: <last_error>`. Edits vẫn kiểm form trước (400/413 trước 404/503).
- Không có header (hoặc header rỗng): giữ nguyên luồng cũ (`registry.route`, provider `gemini` với cookie trong
  `providers.gemini`).
- `GEMINI_IMAGE_CONCURRENCY` là trần số ảnh chạy cùng lúc **của mỗi tài khoản** (request thêm thì xếp hàng).
- Đổi cookie / kết nối lại: tạo client mới trước, thành công mới đổi; client cũ chờ các request đang chạy
  xong (tối đa `REQUEST_TIMEOUT` + 30 giây) rồi mới đóng.

### Health, lưu trữ, khởi động, extension

- `GET /health` (không key) thêm `"accounts": {"total": int, "ready": int}`, không có gì bí mật.
- Lưu ở `data/config.json` khoá `gemini_accounts` (cookie chỉ ở đây), cờ `gemini_accounts_migrated`; file
  ghi quyền `0600`.
- Khởi động: nạp danh sách, kết nối mọi tài khoản đang bật **chạy nền** (app phục vụ ngay, tài khoản
  hiện `starting`; một tài khoản lỗi không chặn tài khoản khác, lỗi ghi vào `last_error`). Tắt app đóng hết client.
- Chuyển đổi một lần: lần khởi động đầu, chưa có tài khoản mà `providers.gemini` có `__Secure-1PSID` thì nhập
  thành "Gemini 1" (cấu hình cũ giữ nguyên). Cờ đặt ở lần khởi động đầu dù có nhập hay không, nên xoá
  "Gemini 1" sau này không bị nhập lại.
- Extension `POST /api/extension/cookies`: ngoài luồng cũ, psid trùng tài khoản nào thì cập nhật
  `__Secure-1PSIDTS` + kết nối lại tài khoản đó; response thêm `gemini_account` (id hoặc `null`).
- Lưu ý: tài khoản "Gemini 1" nhập từ cookie cũ và provider `gemini` cũ chạy 2 client cho cùng psid trong
  một container. Thư viện dùng chung file cache cookie theo psid và chỉ xoay `__Secure-1PSIDTS` khi cache
  cũ hơn 60 giây nên hai client không xoay chồng nhau, nhưng chưa kiểm trên tài khoản thật.

## Fake (dev/test)

Gateway không có chế độ fake. Fake nằm ở **app**: `GATEWAY_FAKE=1` thì `src/server/gateways/fake.ts`
trả PNG thật dựng bằng sharp (ô màu + chữ prompt rút gọn), ảnh "gemini" có dán ngôi sao watermark giả
bằng alpha map của vendor (giống test ground-truth) để kiểm pipeline. Directive lỗi trong prompt:
`[[fake:error=usage_limit]]`, `[[fake:error=no_image]]`, `[[fake:delay=5000]]`.

## Cần kiểm trên tài khoản thật (ghi kết quả vào đây khi đã thử)

- [ ] Sinh ảnh trong chat tạm thời (`GEMINI_IMAGE_TEMPORARY=true`) có ra ảnh không. Nếu không: đặt
      `false` (chat thường + `delete_chat`).
- [ ] Ảnh tham chiếu (đuôi đúng) có được dùng cho image-to-image (giữ đúng sản phẩm) không.
- [ ] `full_size=True` có ra ảnh gốc (2K/4K) không, hay rơi về preview `=s2048`.
- [ ] Model nào cho ảnh đẹp nhất (pro / flash), hạn mức ảnh/ngày theo gói.
- [ ] Ảnh luôn có ngôi sao watermark (VN không có công tắc tắt, trừ AI Ultra).
