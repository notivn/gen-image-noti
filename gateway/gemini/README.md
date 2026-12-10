# Gemini gateway

Gateway FastAPI nói chuẩn OpenAI, bọc thư viện `gemini-webapi` 2.1.1 để tạo ảnh bằng tài khoản web
gemini.google.com (cookie). Vendor từ `giapducthang/topskill` `gateway/` @`b958cc7`, thêm route
`POST /v1/images/edits` (tạo ảnh có ảnh tham chiếu). Giấy phép **AGPL-3.0** (`LICENSE`, `NOTICE`).
Nguồn và danh sách patch: `UPSTREAM.md`.

- **1 container, nhiều tài khoản Google** (từ 2026-12-10): admin dán cookie từng tài khoản qua
  `/admin/api/gemini-accounts`, app chọn tài khoản cho mỗi ảnh bằng header `X-Gemini-Account: <id>`
  (`app/accounts.py`). Mô hình cũ "1 container = 1 tài khoản" (`gemini-gateway-N`) được thay thế; cookie
  cũ trong `providers.gemini` được nhập một lần thành tài khoản "Gemini 1".
- App chỉ gọi qua HTTP trong mạng Docker `ai`: `http://gemini-gateway:22222`.
- Ảnh luôn có ngôi sao watermark của Gemini; gateway không xử lý ảnh, mọi xử lý ở pipeline Node.

## API dùng bởi app

| Route | Xác thực | Ghi chú |
|---|---|---|
| `GET /health` | không | `{"status": "ok" \| "initializing", "models": [...], "accounts": {"total", "ready"}}` |
| `POST /v1/images/edits` | Bearer `API_KEYS` | multipart, 1-3 ảnh tham chiếu, xem hợp đồng đầy đủ trong `UPSTREAM.md`; header `X-Gemini-Account` tùy chọn |
| `POST /v1/images/generations` | Bearer `API_KEYS` | JSON `{prompt, model, n, size, response_format}`; header `X-Gemini-Account` tùy chọn |
| `/admin/api/gemini-accounts` | `X-Admin-Token` | thêm / đổi cookie / bật tắt / xoá / kết nối lại từng tài khoản, xem `UPSTREAM.md` |
| `/admin/api/*` | `X-Admin-Token` (đăng nhập `POST /admin/api/login`) | thêm cookie, kết nối lại, token extension |
| `/api/extension/*` | `X-Extension-Token` | extension trình duyệt đẩy cookie (chỉ path này được ra Internet qua Caddy) |

Lỗi trả `{"detail": "<câu tiếng Việt>"}`: 400 dữ liệu sai, 401 sai key hoặc cookie hết hạn, 413 ảnh quá
10 MB, 422 Gemini không ra ảnh, 429 hết hạn mức, 502 lỗi Gemini, 503 chưa có cookie / chưa sẵn sàng,
504 timeout.

## Biến môi trường chính

| Biến | Mặc định | Ghi chú |
|---|---|---|
| `API_KEYS` | (trống) | **Bắt buộc** ở dự án này. Key trong env luôn hợp lệ |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | `admin@noti.vn`, (trống) | Mật khẩu trống = khóa đăng nhập admin. Env ghi đè `config.json` mỗi lần khởi động (đổi mật khẩu trên WebUI sẽ bị env ghi đè khi restart) |
| `GEMINI_IMAGE_TEMPORARY` | `true` | Tạo ảnh trong chat tạm thời |
| `GEMINI_IMAGE_DELETE_CHAT` | `true` | Khi không tạm thời: xóa hội thoại sau mỗi ảnh (best-effort) |
| `GEMINI_IMAGE_CONCURRENCY` | `2` (compose đặt `1`) | Số lượt song song khi `n > 1`; với header `X-Gemini-Account` còn là trần số ảnh chạy cùng lúc **của mỗi tài khoản** |
| `GEMINI_ACCOUNT_INIT_TIMEOUT` | `60` | Giây chờ khởi tạo client khi thêm / đổi cookie / kết nối lại một tài khoản |
| `GEMINI_WATCHDOG_TIMEOUT` | `120` | Giữ nguyên |
| `PUBLIC_BASE_URL` | `http://127.0.0.1:22222` | Chỉ dùng cho `response_format=url` và hiển thị endpoint extension |

Đủ danh sách: `.env.example`. Dữ liệu (cookie, `config.json`) nằm trong volume `/app/data`.

## Build, test, chạy

```bash
cd gateway/gemini
docker build --target test .                  # pytest (client Gemini giả, không gọi Google)
docker build -t gen-image-gemini-gateway:dev . # image chạy thật (stage cuối "runtime")
# hoặc từ gốc repo:
docker compose -f docker-compose.gateways.yml --profile gemini-gateway up -d --build gemini-gateway
```

Container chạy user không root (uid 10001), rootfs chỉ đọc; chỉ ghi `/app/data` và `/tmp`.

## Nạp cookie Gemini

Cần `__Secure-1PSID` và `__Secure-1PSIDTS` của tài khoản Google (khuyên Firefox: Chromium có DBSC làm
cookie chết sau vài giờ). Chưa có cookie thì gateway trả 503 (không tự chạy phiên khách).

1. Trong app: trang **Tài khoản AI** (app gọi `/admin/api/*` bằng `GEMINI_GATEWAY_ADMIN_EMAIL/PASSWORD`).
2. Hoặc WebUI của gateway qua SSH tunnel: `ssh -L 22242:127.0.0.1:22242 vps` rồi mở
   `http://127.0.0.1:22242/admin`.
3. Hoặc extension "Noti Gemini Sync" đẩy lên `/api/extension/cookies` (cần URL HTTPS công khai).

Gateway tự kết nối lại sau khi nhận cookie, không cần restart.
