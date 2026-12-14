# Kiến trúc kỹ thuật

> Dành cho: mọi agent viết code. Đọc cùng `product.md`. Khi một quyết định ở đây đổi, sửa file này
> trong cùng commit với code.

## 1. Stack

| Lớp           | Lựa chọn                                                                                                                                                                        | Phiên bản tham chiếu (kiểm lại khi cài)                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Web           | Next.js App Router, React, TypeScript strict                                                                                                                                    | next 16.4.5, react 19.2.8, ts 5.9.3                       |
| UI            | Tailwind v4, shadcn (`radix-maia`, `radix-ui`), hugeicons, sonner, vaul                                                                                                         | tailwindcss 4.3.3, radix-ui 1.6.7                         |
| Form/validate | react-hook-form, zod                                                                                                                                                            | rhf 7.89.0, zod 4.6.7                                     |
| DB            | PostgreSQL 18, drizzle-orm + drizzle-kit                                                                                                                                        | drizzle-orm 0.45.3                                        |
| Job queue     | pg-boss (trong Postgres, không cần Redis)                                                                                                                                       | 12.38.0                                                   |
| Auth          | better-auth (email+password, 2FA TOTP, admin plugin)                                                                                                                            | 1.7.7                                                     |
| Ảnh           | sharp; gemini-watermark-remover **vendor** trong `vendor/` (MIT, không cài npm); EXIF tự viết; remove-ai-watermarks (Apache-2.0, Docker, invisible WM research)                 | sharp ^0.34.5, gwr commit bef0303 (1.0.41), raiw 0.86.0   |
| Gateway AI    | Trong `gateway/`: Gemini = FastAPI + gemini-webapi 2.1.1 (Python 3.12); ChatGPT = fork chatgpt2api 3.2.2 (Python 3.13 + console Vue)                                            |                                                           |
| Test          | vitest, msw, Playwright (smoke 390 + 1440)                                                                                                                                      | vitest 5.0.3, playwright 1.63.0                           |
| Runtime       | Node >= 24, pnpm (`packageManager` pin), Docker Compose, Caddy                                                                                                                  | pnpm 11.17.0                                              |

Ghi chú: `pnpm-workspace.yaml` đặt `minimumReleaseAge: 4320` (chỉ nhận bản phát hành >= 3 ngày).

## 2. Sơ đồ dịch vụ (docker-compose)

```
Người dùng ─HTTPS─► caddy ─► web (Next.js :3000) ─► db (Postgres)
                               │        ▲
                               │        └── worker (pg-boss: tạo ảnh, xử lý ảnh, update.check)
                               │                 │
                               │                 ├─HTTP nội bộ (mạng ai)─► chatgpt-gateway (:80)   pool tài khoản ChatGPT
                               │                 ├─HTTP nội bộ (mạng ai)─► gemini-gateway  (:22222) nhiều tài khoản Google (cookie)
                               │                 └─HTTP nội bộ (mạng ai)─► raiw-gateway    (:8000)  gỡ SynthID (GPU, nghiên cứu)
                               └── volume media (/data/media) dùng chung web + worker
extension "Noti Gemini Sync" ─HTTPS─► caddy (chỉ path /api/extension/*) ─► gemini-gateway
updater (docker.sock) ── poll bảng system_update_requests
backup (pg_dump định kỳ)
```

- `web` không gọi gateway cho việc tạo ảnh; chỉ gọi API quản trị (tài khoản, cookie, trạng thái).
  Việc tạo ảnh do `worker` làm (gọi nội bộ, không qua Cloudflare, không lo trần 100s).
- Hai gateway sau profile compose (`chatgpt-gateway`, `gemini-gateway`), chỉ trong mạng `ai`. Cổng host
  chỉ map `127.0.0.1` để debug/SSH tunnel: 33343 (ChatGPT), 22242 (Gemini), tránh trùng gateway khác trên cùng máy.
- Nhiều tài khoản Gemini = nhiều cookie trong một container `gemini-gateway` (dán cookie trên trang Tài khoản
  AI); updater không tạo container gateway (`.agents/references/gateway-gemini.md`).
- Image app/worker/updater pin `@sha256`; hardening: `read_only`, `no-new-privileges`, `cap_drop: ALL`,
  `pids_limit`, `mem_limit` (ChatGPT gateway 2G vì rò RAM khi tạo ảnh, Gemini 512M), log rotation.

## 3. Cấu trúc thư mục

```
gen-image-noti/
├─ AGENTS.md
├─ .agents/            # đặc tả, tham chiếu, skills dùng chung cho mọi AI agent
├─ src/
│  ├─ app/
│  │  ├─ (auth)/login, login/2fa, setup, security/*
│  │  ├─ (dashboard)/(overview)/page.tsx          # Tổng quan
│  │  ├─ (dashboard)/studio/page.tsx               # Tạo ảnh (2 chế độ)
│  │  ├─ (dashboard)/library/page.tsx, [batchId]/page.tsx
│  │  ├─ (dashboard)/assets/page.tsx               # Kho: nhân vật, logo, prompt mẫu
│  │  ├─ (dashboard)/settings/{ai-accounts,image-processing,users,security,updates}/
│  │  ├─ api/{auth/[...all],health,media/[assetId],batches/[id]/status,updates/status,uploads,open-source/gateway}
│  ├─ components/{ui,app}            # vendored, không format lại (xem `src/components/app/VENDORED.md`)
│  ├─ components/{studio,mask-painter,library,lightbox,logo-grid,assets,settings,overview}/
│  ├─ hooks/use-*.ts
│  ├─ lib/                            # an toàn cho client: schemas/, i18n/vi/, logo-grid.ts, action-result.ts, version.ts
│  └─ server/
│     ├─ actions/<feature>.ts         # server actions ("use server")
│     ├─ services/<feature>.ts        # nghiệp vụ, "server-only"
│     ├─ gateways/{chatgpt,gemini,raiw,client,errors,gateway-zh,fake}.ts   # cửa duy nhất gọi gateway
│     ├─ gateways/admin/{chatgpt-accounts,gemini-admin}.ts          # API quản trị gateway
│     ├─ image/{pipeline,watermark,synthid-removal,logo,thumbnail,verify}.ts
│     ├─ image/exif/{exif-writer,camera-profiles,strip-metadata}.ts # thuần
│     ├─ generation/{prompt-builder,scheduler,runner}.ts
│     ├─ storage/{media-store,paths}.ts
│     ├─ jobs/                         # pg-boss: định nghĩa job + handler
│     ├─ updates/, auth/, db/{index.ts,schema/*.ts}, audit/, crypto/
├─ scripts/{migrate,worker,updater,updater-run,updater-core,cli}.ts
├─ gateway/                            # AGPL-3.0, mỗi gateway 1 image riêng
│  ├─ gemini/                          # FastAPI + gemini-webapi, patch /v1/images/edits (LICENSE, NOTICE, UPSTREAM.md, tests/)
│  ├─ chatgpt/                         # fork chatgpt2api: upstream/ pristine + i18n/ + patches/ + Dockerfile
│  └─ raiw/                            # remove-ai-watermarks (Apache-2.0): gỡ SynthID qua diffusion, cần GPU
├─ vendor/                             # MIT, pristine, ngoài src/
│  ├─ gemini-watermark-remover/        # 50 file JS + LICENSE + UPSTREAM.md + package.json {"type":"module"}
│  └─ watermark-worker.mjs             # worker_threads glue
├─ drizzle/                            # migration SQL đánh số
├─ docs/                               # hướng dẫn người dùng tiếng Việt
├─ release-notes/vX.Y.Z.md
├─ tests/e2e/                          # Playwright
└─ deploy/, Caddyfile, docker-compose*.yml, Dockerfile
```

Ranh giới import (eslint): `components/**` không import `@/server/**` (trừ type); worker
không import `next/*`; chỉ `src/server/gateways/**` gọi HTTP tới gateway; chỉ `src/server/image/**` import
`sharp` và nạp `vendor/watermark-worker.mjs` (bằng đường dẫn filesystem, không import tĩnh); chỉ
`src/server/storage/**` đụng filesystem media. `gateway/`, `vendor/` bị loại khỏi eslint + tsconfig.

## 4. Mô hình dữ liệu (drizzle, `casing: snake_case`)

```
users, sessions, accounts, verifications, two_factors      # better-auth sinh
app_settings(key pk, value jsonb, updated_at)               # cài đặt + trạng thái update
activity_log(id, actor_id, action, target_type, target_id, meta jsonb, created_at)

ai_accounts(id, provider 'chatgpt'|'gemini', label, gateway_ref unique, email_hint, plan_hint,
            status 'active'|'usage_limited'|'auth_failed'|'blocked'|'disabled',
            limited_until, default_model, priority int, enabled bool, auto_renew bool,
            access_expires_at, images_today int, last_checked_at, last_error, created_at, updated_at)
  -- chatgpt: gateway_ref = id tài khoản trong pool chatgpt2api ('acct_' + 24 hex), đồng bộ từ GET /api/accounts
  -- gemini:  tài khoản = cookie trong gateway Gemini (1 gateway giữ nhiều tài khoản),
  --          xem .agents/references/gateway-gemini.md

assets(id uuid, kind 'source'|'product'|'mask'|'character'|'background'|'logo'|'master'|'output'|'thumb',
       storage_path, mime, width, height, bytes, sha256, owner_id, created_at, deleted_at)

characters(id, name, tags text[], asset_id → assets, created_by, hidden bool, created_at)
character_images(character_id → characters, asset_id, position)   character_tags(name, lower(name) unique)
backgrounds / background_images / background_tags: cùng cấu trúc, cho Kho → Ảnh nền
  (generation_batches.background_id, tuỳ chọn ở cả 2 chế độ)

logo_presets(id, name, asset_id → assets, cell_row 0..5, cell_col 0..5, opacity numeric 0..1,
             scale numeric (0.1..1, theo ô), padding numeric, is_default bool, created_by, updated_at)

prompt_templates(id, mode 'feedback'|'compose', name, description, body text, variations text[],
                 default_count 1..20, default_aspect, provider_pref 'auto'|'random'|'chatgpt'|'gemini',
                 preview_asset_id, active bool, sort int, updated_by, updated_at)
prompt_template_revisions(id, template_id, body, variations, edited_by, created_at)

generation_batches(id uuid, mode, owner_id, template_id, user_note, scene_text, count 1..20,
                   aspect, provider_pref, logo_preset_id null,
                   source_asset_id, product_asset_id, product_mask_asset_id, character_id,
                   status 'queued'|'running'|'done'|'partial'|'failed'|'cancelled',
                   done_count, failed_count, created_at, finished_at,
                   cancel_requested_at null)  -- lần "Huỷ lô" gần nhất (item queued trước đó không chạy lại)

generation_items(id uuid, batch_id, idx 0..19, status 'queued'|'generating'|'processing'|'done'|'failed'|'cancelled',
                 variation text, prompt_final text, provider, ai_account_id, model,
                 attempts int, error_code, error_message,
                 raw_asset_id, master_asset_id, output_asset_id, thumb_asset_id,
                 watermark_removed bool, watermark_tier text, exif jsonb, logo_preset_id,
                 queued_at, started_at, finished_at)
                 -- unique(batch_id, idx)

output_versions(id, item_id, kind 'plain'|'logo', logo_config jsonb, output_asset_id, created_at)

share_links(id, item_id → generation_items CASCADE, batch_id → generation_batches CASCADE, created_by,
            token_hash unique (sha256), token_enc (AES-GCM, ENCRYPTION_KEYS), mode 'account'|'public'|'password',
            password_hash (scrypt), access_version, allow_download, expires_at, revoked_at, revoked_by,
            view_count, last_viewed_at, created_at, updated_at)
            -- xem .agents/references/share-links.md

system_update_requests(...)   # xem update-system.md
```

## 5. Luồng tạo ảnh

1. **Tải ảnh lên**: client nén nhẹ phía trình duyệt nếu > 4096px (giữ chất lượng), upload qua route
   `POST /api/uploads` (multipart, giới hạn 15 MB, kiểm MIME bằng sharp), server xóa metadata, lưu
   `assets`, trả `assetId`. Mask lưu riêng (`kind='mask'`).
2. **Tạo lô** (server action `createBatchAction`): zod validate → tạo `generation_batches` + N
   `generation_items` (mỗi item gán 1 biến thể xáo trộn từ template) → enqueue N job `generate-item`
   trong cùng transaction (pg-boss hỗ trợ dùng chung connection) → trả `batchId`.
3. **Worker `generate-item`** (concurrency toàn cục tối đa 6):
   - `scheduler.pickSlot(providerPref)`: Gemini = chọn instance `active`, `enabled`, không bị giới hạn, ít
     việc nhất, theo `priority`, **1 ảnh/instance/lúc** (advisory lock Postgres). ChatGPT = gateway tự chọn
     tài khoản trong pool; app chỉ giới hạn số ảnh đồng thời = số tài khoản ChatGPT đang khả dụng (tối đa
     2/tài khoản). `auto` = luân phiên ChatGPT/Gemini theo sức khỏe. `random` (chốt 2026-12-11) = mọi tài khoản
     khả dụng của cả hai bên theo thứ tự ngẫu nhiên, mỗi ảnh giữ trọn mọi slot của tài khoản (1 ảnh/tài khoản/lúc, kể
     cả ChatGPT) để các ảnh trong lô chạy song song trên các tài khoản khác nhau.
   - `prompt-builder` ghép prompt (template + biến thể + ghi chú/mô tả + câu tỉ lệ tiếng Anh cho ChatGPT /
     `size` WxH cho Gemini), chuẩn bị ảnh tham chiếu (ảnh highlight + crop từ mask, nhân vật; mask PNG
     gửi kèm cho ChatGPT).
   - Gọi `POST /v1/images/edits` (multipart, `n=1`, `b64_json`; không có ảnh tham chiếu thì
     `/v1/images/generations`). Timeout: ChatGPT 240s, Gemini 360s. Chat tạm thời / ẩn chat do gateway lo
     (xem `gateway-*.md`).
   - Lưu raw → `image/pipeline` (gỡ watermark nếu gemini → master PNG → logo nếu có → JPG → EXIF ngẫu
     nhiên → thumbnail webp 512px → `verify`) → cập nhật item `done`, tăng `done_count`.
   - Lỗi (mã chung ở `gateways/errors.ts`): `usage_limit` → Gemini: đánh dấu `usage_limited` tới
     `limited_until`; ChatGPT: KHÔNG đánh dấu dòng app đã chọn (gateway tự chọn tài khoản trong pool), chỉ
     yêu cầu đồng bộ tài khoản (có giới hạn tần suất) và nếu cả pool hết (`no_available_account`) thì tạm
     dừng mọi dòng ChatGPT vài phút; đưa job lại hàng đợi, ưu tiên tài khoản khác. `auth_failed` → Gemini:
     đánh dấu instance; ChatGPT: đồng bộ tài khoản. `no_image` → item `failed` (không retry, hiện lý do);
     `timeout`/`internal`/`busy` → retry tối đa 2 lần, backoff; `GATEWAY_UNAVAILABLE` → tạm dừng instance đó
     (ChatGPT: cả provider) ~3 phút (`usage_limited` + `last_error`), item về `queued` "đang chờ", ưu tiên
     tài khoản khác, lượt này không tính vào `MAX_ATTEMPTS`. Danh sách `exclude` chỉ là ưu tiên: không còn
     tài khoản nào khác thì vẫn dùng. Hết tài khoản khả dụng → item ở `queued` với lý do "Đang chờ tài
     khoản AI", kiểm lại sau 15 s, chờ quá 5 phút thì giãn dần tới tối đa 5 phút/lần.
   - Ảnh tham chiếu gửi gateway luôn <= 9 MB/ảnh (gateway Gemini từ chối > 10 MB): highlight/crop là JPEG
     q90 cạnh dài <= 2048, ảnh nào vẫn quá thì nén lại (`image/fit-bytes.ts`).
   - **Thu hồi item bị bỏ dở** (`generation/reaper.ts`, job cron `generation-reaper` mỗi phút + 1 lần khi
     worker khởi động): item `generating`/`processing` không có nhịp tim (`heartbeat_at`, runner ghi mỗi 30 s)
     quá 2 phút, hoặc chạy quá 12 phút (`generation/liveness.ts`) → worker đã chết (khởi động lại, crash, OOM;
     ảnh gateway đã trả về cho worker chết thì mất, phải tạo lại) → `queued` + job mới
     (quá `MAX_ATTEMPTS` → `failed`; lô đã huỷ/xoá → `cancelled`); item `queued` quá 5 phút mà không còn
     job pg-boss nào → gửi job mới. Gửi job lỗi → item `failed` (`enqueue_failed`), không treo.
4. **Tiến độ**: client poll `GET /api/batches/[id]/status` mỗi 2s khi còn item chưa xong (dừng khi tab
   ẩn), trả trạng thái gọn + URL thumbnail của item mới xong. (Không dùng WebSocket.)
5. **Hủy lô**: item `queued` → `cancelled`, lô ghi `cancel_requested_at`; item đang chạy được để chạy xong,
   nhưng nếu nó phải quay lại hàng đợi (lỗi tạm, worker dừng) thì bị `cancelled` thay vì chạy lại. Item
   bấm "Thử lại" sau khi huỷ (queued_at mới hơn) không bị ảnh hưởng; "Thử lại" đặt lại `attempts` = 0.

## 6. Lưu trữ & phục vụ ảnh

- Volume `/data/media`, đường dẫn `YYYY/MM/<uuid>.<ext>`. Không bao giờ ghép đường dẫn từ input người dùng.
- Phục vụ qua `GET /api/media/[assetId]` có kiểm quyền (owner hoặc admin hoặc cài đặt "xem ảnh cả đội"),
  `Cache-Control: private, max-age=31536000, immutable`, hỗ trợ `?download=1` (đặt
  `Content-Disposition` với tên file kiểu camera `IMG_YYYYMMDD_HHMMSS.jpg`).
- Tải nhiều ảnh: `GET /api/batches/[id]/download?items=...` stream file zip (không giữ cả zip trong RAM).
- Master PNG, raw không bao giờ cho tải; chỉ output JPG.
- Link chia sẻ: `GET /s/<token>/image` là đường duy nhất ra ảnh cho người ngoài (kiểm lại link mỗi request,
  `no-store`, không lộ asset id); `/api/media` không bao giờ được đưa ra. Xem `.agents/references/share-links.md`.

## 7. Bảo mật

- Token/cookie AI chỉ ở gateway (volume riêng). App lưu `gateway_ref`. Khóa app↔gateway >= 32 ký tự
  trong `.env`, khác nhau cho từng gateway; Gemini bắt buộc đặt `API_KEYS` (không để `/v1` mở).
- Mật khẩu admin gateway Gemini và auth key ChatGPT chỉ ở server, không bao giờ ra client/HTML.
- Mọi dữ liệu gateway trả về được chuẩn hóa tại biên (kiểu nguyên thủy, email che, redact JWT/base64).
- Server action: `requireUserForAction({ role })` → zod → service → activity log trong cùng transaction.
- Thao tác nhạy cảm (thêm tài khoản AI, cập nhật phiên bản, đổi vai trò) cần xác thực lại (password + TOTP).
- Upload: kiểm MIME thật bằng sharp, giới hạn kích thước/pixel (`limitInputPixels`), xóa metadata.
- Log redact token, cookie, `Authorization`. Không log prompt kèm ảnh base64.
- Rate limit: tạo lô (ví dụ 10 lô/10 phút/người), upload, đăng nhập.
- AGPL: route `/api/open-source/gateway` trả tarball mã nguồn gateway đang chạy.
- Link chia sẻ `/s/<token>` (công khai, không qua `src/proxy.ts`): token 256 bit chỉ lưu hash, mật khẩu scrypt +
  rate limit theo link + IP, cookie mở khoá ký HMAC, 404 chung cho mọi trường hợp không hợp lệ, CSP / Referrer /
  noindex riêng, token bị che trong log (app + Caddy). Chi tiết + test: `.agents/references/share-links.md`.

## 8. Môi trường (`.env.example`, chú thích tiếng Việt)

`APP_DOMAIN`, `ACME_EMAIL`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `POSTGRES_PASSWORD`, `DATABASE_URL`,
`ENCRYPTION_KEYS`, `SETUP_TOKEN`, `APP_TIMEZONE=Asia/Ho_Chi_Minh`, `MEDIA_DIR=/data/media`,
`CHATGPT_GATEWAY_URL=http://chatgpt-gateway:80`, `CHATGPT_GATEWAY_AUTH_KEY`, `CHATGPT_GATEWAY_HOST_PORT`,
`GEMINI_GATEWAYS=gemini-1=http://gemini-gateway:22222` (nhiều instance cách nhau dấu phẩy),
`GEMINI_GATEWAY_API_KEY`, `GEMINI_GATEWAY_ADMIN_EMAIL`, `GEMINI_GATEWAY_ADMIN_PASSWORD`,
`GEMINI_GATEWAY_PUBLIC_URL`, `GEMINI_GATEWAY_HOST_PORT`, `GEMINI_IMAGE_TEMPORARY`, `GATEWAY_FAKE`,
`RAIW_GATEWAY_URL`, `RAIW_GATEWAY_API_KEY`, `RAIW_GATEWAY_HOST_PORT`,
`COMPOSE_PROFILES` (vd `chatgpt-gateway,gemini-gateway,raiw-gateway`), `APP_VERSION`, `HOST_PROJECT_DIR`, `UPDATE_REPO`, `UPDATE_GITHUB_TOKEN`,
`APP_IMAGE`, `BACKUP_KEEP_DAYS`. App đọc và validate env ở `src/server/env.ts` (zod), thiếu biến bắt buộc
thì không khởi động.

## 9. Kiểm thử

- Unit (vitest, cạnh code `*.test.ts`): `logo-grid`, `exif` (test camera-profiles + exif-writer,
  seeded rng), `prompt-builder`, `scheduler`, `watermark` (test ground-truth), `image/pipeline`
  (fixture metadata C2PA giả → kiểm đã sạch; test so vị trí: gỡ watermark trước encode, EXIF sau encode),
  `gateways/*` (ánh xạ lỗi, dịch tiếng Trung, chuẩn hóa tại biên, không lộ token), schemas, i18n không em dash.
- Gateway Gemini (pytest, Docker stage `test`): route `/v1/images/edits` với GeminiClient giả.
  Gateway ChatGPT: build image + smoke (console 200, `/v1/models` 401 khi sai key).
- E2E (Playwright, `GATEWAY_FAKE=1`): đăng nhập, tạo lô 4 ảnh feedback, ghép UGC có tô mask, mở lightbox,
  chèn logo, tải zip, cập nhật (mô phỏng). Chạy ở 2 project `smoke-390` và `smoke-1440`.
- CI (`.github/workflows/ci.yml`): guard file bí mật → install frozen → lint → typecheck → schema drift →
  migrate → test → build → gateway test.

## 10. Quyết định đã chốt (ADR ngắn)

| #   | Quyết định                                                                                                   | Lý do                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| 1   | Gateway + xóa watermark: dùng mã gateway có sẵn của tác giả, đưa vào repo (2026-12-09)                       | Chủ dự án chỉ định; mã đó đã tạo ảnh chạy thật, API chuẩn OpenAI, quản lý tài khoản, Việt hóa       |
| 2   | 1 request gateway = 1 ảnh; vòng lặp N ảnh ở worker                                                           | Hạn 170s chung của chatgpt2api; dễ chia nhiều tài khoản, retry từng ảnh                             |
| 3   | Chat tạm thời / ẩn chat do gateway lo (Gemini `temporary`, ChatGPT `image_remove_conversation_after_result`) | Yêu cầu chống spam lịch sử                                                                          |
| 4   | Xử lý metadata/watermark ở Node (sharp + worker_threads), không ở gateway                                    | Một chỗ chịu trách nhiệm, test dễ                                                                   |
| 9   | Cả 2 gateway nói chung 1 hợp đồng `/v1/images/edits` (OpenAI)                                                | 1 client TS; Gemini thêm route bằng patch nhỏ                                                       |
| 10  | chatgpt2api giữ `upstream/` pristine, sửa bằng `patches/` + i18n lúc build                                   | Sync upstream sạch (chống anti-bot cần nâng bản thường xuyên)                                       |
| 11  | Watermark remover vendor 50 file, không cài npm                                                              | Gói npm 47 MB vì kèm ONNX cho video                                                                 |
| 5   | Lưu master PNG sạch, xuất JPG từ master                                                                      | Chèn logo/đổi metadata không nén chồng                                                              |
| 6   | Poll 2s thay vì WebSocket/SSE                                                                                | Đơn giản, chạy tốt sau Caddy/Cloudflare                                                             |
| 7   | Updater dạng container + GitHub Releases + cosign                                                            | Cùng stack Node, có sẵn UI                                                                          |
| 8   | Nghiên cứu gỡ SynthID qua diffusion regeneration (remove-ai-watermarks, raiw-gateway)                        | Mục đích nghiên cứu; tùy chọn, cần GPU, mặc định tắt; có thể ảnh hưởng chi tiết nhỏ                 |
