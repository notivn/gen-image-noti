---
name: port-gateway
description: Maintain, update or extend the ChatGPT / Gemini web gateways (Python, AGPL) in gateway/ (gemini: FastAPI + gemini-webapi with the /v1/images/edits patch; chatgpt: chatgpt2api fork with pristine upstream, i18n, patches), plus the TS clients, error mapping, account admin and fake mode in src/server/gateways/. Use for any work under gateway/ or src/server/gateways/.
---

# port-gateway

## Chuẩn bị

1. Đọc `.agents/references/gateway-gemini.md` và/hoặc `gateway-chatgpt.md`.
2. Đọc `gateway/gemini/UPSTREAM.md` (danh sách GEN-IMAGE PATCH, phiên bản gemini-webapi) và
   `gateway/chatgpt/UPSTREAM.md` (chatgpt2api 3.2.2, commit `9d3e6fc4`, danh sách patch/i18n). Mã gateway
   được bảo trì trực tiếp trong repo này.
3. Khi đổi phiên bản upstream công khai (`yukkcat/chatgpt2api`, `HanaokaYuzu/Gemini-API`): clone vào thư
   mục tạm (không vào repo), so với bản đang vendor, cập nhật `UPSTREAM.md` và tài liệu tham chiếu trước khi code.
4. Đọc thêm phía app: `src/server/gateways/admin/{chatgpt-accounts,gemini-admin}.ts`,
   `src/server/gateways/gateway-zh.ts`, `src/server/gateways/errors.ts`.
5. Không bao giờ dựa vào trí nhớ về giao thức ChatGPT/Gemini: đọc mã.

## Quy tắc

- `gateway/chatgpt/upstream/` **pristine**: không sửa tay. Thay đổi đi qua `patches/*.patch` (áp trong
  Dockerfile ở anchor "PHASE 2/3") hoặc từ điển `i18n/`. Ghi mọi patch vào `UPSTREAM.md`.
- `gateway/gemini/`: sửa trực tiếp nhưng đánh dấu `# GEN-IMAGE PATCH (YYYY-MM-DD): lý do` và ghi vào
  `UPSTREAM.md`. Giữ patch nhỏ, dễ đối chiếu với mã gốc.
- Giữ `LICENSE` (AGPL-3.0), `NOTICE`, `UPSTREAM.md` cho cả hai. App chỉ gọi gateway qua HTTP.
- Hợp đồng chung: `POST /v1/images/edits` multipart (`image[]` 1-3, `prompt`, `model`, `n=1`,
  `response_format=b64_json`, `mask` chỉ ChatGPT) → `{created, data:[{b64_json}]}`.
- Ảnh tham chiếu cho Gemini phải ghi ra file tạm có **đuôi thật** (đoán bằng magic bytes).
- Chỉ lấy `generated_images` của Gemini, không lấy `web_images`. Giữ tiền tố "Generate an image. ".
- Không gửi `size` cho ChatGPT (nó nhồi câu tiếng Trung); thêm câu tỉ lệ tiếng Anh vào prompt.
- Chat tạm thời: Gemini `GEMINI_IMAGE_TEMPORARY`; ChatGPT bật `image_remove_conversation_after_result`
  qua `PATCH /api/settings` (lấy `revision` trước, body chỉ `revision` + cờ, 409 thử lại 1 lần).
- Client TS: chuẩn hóa tại biên (kiểu nguyên thủy, che email, `redactSecrets`), gateway 401/403 → app 502
  `GATEWAY_UNAVAILABLE`, dịch lỗi tiếng Trung bằng `gateway-zh.ts`, login/logout admin Gemini trong `finally`.
- Compose: `${VAR:-}` (không `:?`) cho biến của service sau profile; ChatGPT chỉ mount `/app/data`,
  `mem_limit` 2G.
- Không log token/cookie/PSID/auth key. Không chụp màn hình trang có token. Test chỉ dùng fake.
- Fake ở app (`GATEWAY_FAKE=1`, `src/server/gateways/fake.ts`): PNG thật bằng sharp, ảnh "gemini" có
  ngôi sao giả; directive `[[fake:error=...]]`, `[[fake:delay=ms]]`.

## Kiểm

- `cd gateway/gemini && docker build --target test .` xanh (pytest route edits).
- `docker compose --profile chatgpt-gateway build chatgpt-gateway` xanh; smoke: console 200, `/v1/models`
  401 khi sai key, 200 khi đúng key (không có tài khoản thì chỉ kiểm tới đó).
- `pnpm test` cho `src/server/gateways/**` (ánh xạ lỗi, dịch, chuẩn hóa, không lộ token).
- Nếu chủ dự án cấp tài khoản thật: thử 1 ảnh mỗi provider, ghi kết quả (thời gian, chat tạm, ảnh tham
  chiếu có giữ sản phẩm không) vào mục "Cần kiểm" của tài liệu tham chiếu.
