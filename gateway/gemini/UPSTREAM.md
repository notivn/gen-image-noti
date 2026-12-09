# Gemini gateway - nguồn vendor và patch

## Nguồn

| | |
|---|---|
| Repo gốc | `giapducthang/gemini-api` (private) |
| Repo vendor trực tiếp | `giapducthang/topskill` (private), thư mục `gateway/` |
| Commit topskill | `b958cc7` (2026-12-09) |
| Ngày vendor vào gen-image-noti | 2026-12-09 |
| Thư viện lõi | `gemini-webapi==2.1.1` (HanaokaYuzu, AGPL-3.0) |
| Giấy phép | AGPL-3.0 (`LICENSE`, chép từ `yukkcat/chatgpt2api` vì topskill `gateway/` không kèm) |

Đã chép: `app/`, `Dockerfile`, `requirements.txt`, `.env.example`, `.dockerignore`.
Không chép: `test_client.py`, `DEPLOY.md`, `README.md` (phần Caddy riêng), `.env.production.example`.

## Danh sách GEN-IMAGE PATCH

Mỗi chỗ sửa mã topskill có comment `# GEN-IMAGE PATCH (YYYY-MM-DD): lý do`.
Tìm nhanh: `grep -rn "GEN-IMAGE PATCH" app Dockerfile requirements.txt .env.example .dockerignore`.

| # | File | Tóm tắt |
|---|---|---|
| 1 | `app/edits.py` (mới), `app/main.py` | Route `POST /v1/images/edits`: multipart `image`/`image[]` 1-3 ảnh png/jpeg/webp <= 10 MB, đoán định dạng bằng magic bytes, ghi vào thư mục tạm riêng của request với đuôi thật, `mask` nhận và bỏ qua, luôn xóa thư mục tạm |
| 2 | `app/edits.py` | `mimetypes.add_type("image/webp", ".webp")`: Python 3.12 slim không biết `.webp`, gemini-webapi sẽ upload WebP thành `application/octet-stream` |
| 3 | `app/main.py` | Tách `_images_response()` dùng chung cho `/generations` và `/edits` (không đổi hành vi) |
| 4 | `app/providers/gemini.py`, `app/providers/base.py` | `_generate_one_image(prompt, model, files=None)` và `generate_images(..., files=None)` truyền ảnh tham chiếu (đường dẫn) vào `client.generate_content(files=...)` |
| 5 | `app/providers/gemini.py` | Không ra ảnh (không có candidate / `generated_images` rỗng) trả **422** thay cho 502, cho cả `/generations` và `/edits` |
| 6 | `app/providers/gemini.py`, `app/config.py` | `GEMINI_IMAGE_DELETE_CHAT` (mặc định `true`): khi `GEMINI_IMAGE_TEMPORARY=false`, sau khi tải ảnh xong gọi `client.delete_chat(cid)` (cid = `ModelOutput.metadata[0]`), best-effort, trần 30 giây, nuốt lỗi |
| 7 | `app/providers/gemini.py` | Chưa có cookie `__Secure-1PSID` thì không tạo `GeminiClient` (gemini-webapi 2.1.1 sẽ rơi về phiên khách), provider báo chưa sẵn sàng, route trả 503 |
| 8 | `app/main.py` | Key trong env `API_KEYS` luôn hợp lệ (cộng với key trong `config.json`); log cảnh báo khi không có key nào |
| 9 | `app/store.py` | Env `ADMIN_EMAIL`/`ADMIN_PASSWORD` (nếu khác rỗng) ghi đè `config.json` ở mỗi lần khởi động (app dùng cùng biến để đăng nhập admin) |
| 10 | `app/admin.py` | Từ chối đăng nhập admin (503) khi mật khẩu admin rỗng (compose map `${...:-}` nên quên đặt biến là mật khẩu rỗng) |
| 11 | `app/config.py` | Thêm `gemini_image_delete_chat`, `edit_max_images` (3), `edit_max_image_bytes` (10 MB) |
| 12 | `requirements.txt`, `requirements.lock` (mới) | Pin chính xác mọi gói; thêm `python-multipart==0.0.34` (FastAPI cần để đọc form multipart); lock đầy đủ kèm hash |
| 13 | `Dockerfile` | Multi-stage `app` / `test` / `runtime` (cuối); cài từ lock `--require-hashes --no-deps`; user không root uid 10001; `PYTHONDONTWRITEBYTECODE=1`; chép `LICENSE` + `NOTICE` vào image |
| 14 | `.env.example` | Bỏ mật khẩu mẫu `123456`, ghi chú `API_KEYS` bắt buộc, liệt kê biến tạo ảnh |
| 15 | `.dockerignore` | Bỏ `.pytest_cache/` |

File mới của gen-image-noti (không có ở topskill): `app/edits.py`, `tests/`, `requirements.lock`,
`requirements-dev.txt`, `requirements-dev.lock`, `README.md`, `LICENSE`, `NOTICE`, `UPSTREAM.md`.

## Hợp đồng `POST /v1/images/edits`

`multipart/form-data`, header `Authorization: Bearer <API_KEYS>` (hoặc `X-API-Key`).

| Field | Bắt buộc | Ghi chú |
|---|---|---|
| `image` / `image[]` | có | 1-3 file PNG/JPEG/WebP, mỗi file <= 10 MB, định dạng theo magic bytes |
| `prompt` | có | gateway tự thêm tiền tố `Generate an image. ` |
| `model` | không | `gemini-pro`, `gemini-flash`... (bỏ trống = mặc định gateway; đuôi `@session` bị bỏ qua) |
| `n` | không | số nguyên, kẹp 1..4 (app luôn gửi 1) |
| `size` | không | `WxH` (đổi thành câu tỉ lệ) hoặc `auto` |
| `response_format` | không | `b64_json` (mặc định) hoặc `url` |
| `mask` | không | nhận và bỏ qua |

Kết quả `200`: `{"created": <unix>, "data": [{"b64_json": "<base64 thuần>"}]}` (hoặc `{"url": ...}`).

| Mã | Khi nào |
|---|---|
| 400 | không phải multipart, form hỏng, prompt rỗng, `n` không phải số, `response_format` lạ, 0 ảnh hoặc > 3 ảnh, file rỗng, sai magic bytes, field ảnh là chữ |
| 401 | thiếu/sai API key; hoặc cookie Gemini hết hạn (`AuthError`, `UNAUTHENTICATED`) |
| 413 | một ảnh > 10 MB, hoặc `Content-Length` > 41 MB |
| 422 | Gemini không trả ảnh sinh nào (bị từ chối, chỉ có ảnh web, không có candidate) |
| 429 | hết hạn mức / bị chặn tạm thời |
| 502 | lỗi khác của Gemini (`APIError`, `GeminiError`) |
| 503 | client chưa sẵn sàng (chưa có cookie, khởi tạo lỗi) |
| 504 | timeout |

`detail` của lỗi là câu tiếng Việt.

## Sync bản mới từ topskill

1. Clone topskill vào scratchpad (không clone vào repo này), ghi commit mới.
2. Thay **cả** `app/` bằng `gateway/app/` mới (giữ lại `app/edits.py` của ta).
3. Áp lại từng patch trong bảng trên (tìm comment `GEN-IMAGE PATCH` trong bản cũ bằng git diff).
4. So `gateway/requirements.txt`, `Dockerfile`, `.env.example` của topskill với bản này, mang thay
   đổi của họ sang (giữ pin chính xác + lock).
5. Cập nhật bảng "Nguồn" (commit, ngày) và danh sách patch ở đây.
6. `docker build --target test .` phải xanh.

## Nâng phiên bản gói

Sửa pin trong `requirements.txt` / `requirements-dev.txt` (bản đã phát hành >= 3 ngày), rồi sinh lại lock
trong container cùng base image (đổi ngày `--exclude-newer` thành hôm nay trừ 3 ngày):

```bash
cd gateway/gemini
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W 2>/dev/null || pwd):/w" -w /w python:3.12.15-slim sh -c '
  pip install -q uv==0.13.13 &&
  uv pip compile requirements.txt --generate-hashes --universal --python-version 3.12 \
    --exclude-newer 2026-12-06T00:00:00Z \
    --custom-compile-command "see UPSTREAM.md (Nang phien ban goi)" -o requirements.lock &&
  uv pip compile requirements-dev.txt -c requirements.lock --generate-hashes --universal \
    --python-version 3.12 --exclude-newer 2026-12-06T00:00:00Z \
    --custom-compile-command "see UPSTREAM.md (Nang phien ban goi)" -o requirements-dev.lock'
docker build --target test .
```

## Giữ nguyên từ topskill (không đổi)

Python `3.12.15-slim` (tổ hợp đã chạy ở topskill với gemini-webapi 2.1.1), tiền tố
`Generate an image. `, chỉ lấy `generated_images`, `image.save()` không đuôi + `full_size` mặc định,
`_size_hint`, `GEMINI_WATCHDOG_TIMEOUT=120`, `REQUEST_TIMEOUT=300`, ánh xạ lỗi `to_http_error`
(trừ patch 5), WebUI `/admin`, API extension, đồng bộ cookie PostgreSQL (tắt ở dự án này).
