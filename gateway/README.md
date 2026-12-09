# gateway/ - cổng AI (AGPL-3.0)

Hai gateway Python chạy thành container riêng, nói API chuẩn OpenAI. App Next.js **chỉ gọi qua HTTP**
(từ `src/server/gateways/**`), không import mã ở đây. Toàn bộ thư mục này là **AGPL-3.0**: giữ
`LICENSE`, `NOTICE`, `UPSTREAM.md`; mọi chỗ sửa mã nguồn gốc đánh dấu `GEN-IMAGE PATCH (YYYY-MM-DD): lý do`.

| Thư mục | Là gì | Nguồn |
|---|---|---|
| `gemini/` | FastAPI bọc `gemini-webapi` 2.1.1, tạo ảnh bằng cookie tài khoản gemini.google.com. 1 container = 1 tài khoản Google. Có thêm `POST /v1/images/edits` (ảnh tham chiếu) | `giapducthang/topskill` `gateway/` @`b958cc7` |
| `chatgpt/` | chatgpt2api 3.2.2: pool tài khoản ChatGPT (OAuth, tự gia hạn), console quản trị, `/v1/images/generations` + `/v1/images/edits`. `upstream/` pristine, Việt hóa lúc build qua `i18n/`, patch riêng ở `patches/` (chưa có) | `yukkcat/chatgpt2api` @`9d3e6fc4` qua topskill `chatgpt-gateway/` @`b958cc7` |

Chi tiết: `gemini/README.md`, `gemini/UPSTREAM.md`, `chatgpt/UPSTREAM.md`, `chatgpt/patches/README.md`,
và tài liệu dự án `.agents/references/gateway-{gemini,chatgpt}.md`.

## Build, test, chạy

Compose riêng cho gateway: `docker-compose.gateways.yml` ở gốc repo (profile `gemini-gateway`,
`chatgpt-gateway`, mạng `ai`, volume `gemini_gateway_data`, `chatgpt_gateway_data`).

```bash
# Test gateway Gemini (pytest trong Docker, client giả)
cd gateway/gemini && docker build --target test .

# Build + chạy (ghép với compose chính)
docker compose -f docker-compose.yml -f docker-compose.gateways.yml \
  --profile gemini-gateway --profile chatgpt-gateway up -d --build

# Kiểm nhanh (cổng host chỉ 127.0.0.1)
curl -fsS http://127.0.0.1:22242/health                    # Gemini
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:33343/   # console ChatGPT
```

Biến `.env` (mọi biến dùng `${VAR:-}` trong compose, không `:?`):

| Biến | Dùng cho |
|---|---|
| `GEMINI_GATEWAY_API_KEY` | `API_KEYS` của gateway Gemini, app gửi Bearer. Bắt buộc, >= 32 ký tự ngẫu nhiên |
| `GEMINI_GATEWAY_ADMIN_EMAIL`, `GEMINI_GATEWAY_ADMIN_PASSWORD` | Đăng nhập `/admin/api/*` của gateway Gemini (app dùng cùng giá trị) |
| `GEMINI_GATEWAY_PUBLIC_URL`, `GEMINI_GATEWAY_DEFAULT_MODEL`, `GEMINI_GATEWAY_HOST_PORT` (22242), `GEMINI_GATEWAY_MEM_LIMIT` (512m) | Tùy chọn |
| `GEMINI_IMAGE_TEMPORARY` (true), `GEMINI_IMAGE_DELETE_CHAT` (true) | Chat tạm thời / xóa hội thoại sau mỗi ảnh |
| `CHATGPT_GATEWAY_AUTH_KEY` | Bearer `/v1` + đăng nhập console chatgpt2api. Bắt buộc, >= 32 ký tự; trống thì container không khởi động |
| `CHATGPT_GATEWAY_URL`, `CHATGPT_GATEWAY_HOST_PORT` (33343), `CHATGPT_GATEWAY_MEM_LIMIT` (2g) | Tùy chọn |

## Thêm tài khoản

- **ChatGPT**: trong app, trang **Tài khoản AI** -> Đăng nhập OpenAI (OAuth, có refresh token, tự gia
  hạn; khuyên dùng) hoặc dán access token (không tự gia hạn). Dự phòng: console của chatgpt2api qua SSH
  tunnel `ssh -L 33343:127.0.0.1:33343 vps` rồi mở `http://127.0.0.1:33343/`, đăng nhập bằng
  `CHATGPT_GATEWAY_AUTH_KEY`.
- **Gemini**: trong app, trang **Tài khoản AI** -> nhập cookie `__Secure-1PSID` + `__Secure-1PSIDTS`
  (app gọi `/admin/api/*` của gateway). Dự phòng: WebUI `/admin` của gateway qua SSH tunnel cổng 22242,
  hoặc extension "Noti Gemini Sync". Mỗi tài khoản Google cần một container riêng.

Token, cookie, key chỉ nằm trong volume của gateway và `.env` server; không log, không commit, không
chụp màn hình. Dùng tài khoản riêng: đây là giao diện web không chính thức, có thể bị khóa.
