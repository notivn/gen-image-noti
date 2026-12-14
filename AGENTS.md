# AGENTS.md

Hướng dẫn cho mọi AI coding agent (Claude Code, Codex, Cursor, Gemini CLI...) làm việc trong repo này.
Claude Code: xem thêm `CLAUDE.md` nếu có.

## Dự án là gì

Web tự host tạo **ảnh feedback / ảnh UGC** cho sản phẩm, theo style **noti.vn**, ưu tiên điện thoại:

- Từ 1 ảnh gốc → 1-20 ảnh biến thể; hoặc ghép ảnh đồ vật + nhân vật + mô tả (có bút tô đồ vật).
- Tạo ảnh qua tài khoản web **ChatGPT** và **Gemini** (gateway Python), mỗi ảnh một **chat tạm thời**.
- Ảnh ra tự gỡ watermark Gemini, xóa metadata AI, ghi EXIF ngẫu nhiên, xuất `.jpg`, chèn logo lưới 6x6.
- Admin sửa Prompt mẫu, Logo, Nhân vật, Tài khoản AI; kiểm tra & cập nhật phiên bản trên giao diện.

## Trạng thái hiện tại

**Đã phát hành** (từ v0.1.0, xem `release-notes/`), mã nguồn mở theo AGPL-3.0 từ 2026-12-14. Việc còn mở xem các ô
`[ ]` trong `.agents/specs/roadmap.md`: thử thật với tài khoản ChatGPT/Gemini, patch ChatGPT sau khi kiểm
thật, điểm Lighthouse Performance trên VPS.

## Đọc gì trước khi làm

| Việc                             | Đọc                                                             |
| -------------------------------- | --------------------------------------------------------------- |
| Bất kỳ việc gì                   | `.agents/specs/product.md`, `.agents/specs/architecture.md`     |
| Chọn việc tiếp theo              | `.agents/specs/roadmap.md`, `.agents/specs/open-questions.md`   |
| UI / component / trang           | `.agents/references/noti-design-system.md` + skill `noti-ui`    |
| Gateway ChatGPT                  | `.agents/references/gateway-chatgpt.md` + skill `port-gateway`  |
| Gateway Gemini                   | `.agents/references/gateway-gemini.md` + skill `port-gateway`   |
| Xử lý ảnh, logo, EXIF, watermark | `.agents/references/image-pipeline.md` + skill `image-pipeline` |
| Ghép UGC, bút tô                 | `.agents/references/ugc-compose.md`                             |
| Phiên bản, cập nhật, phát hành   | `.agents/references/update-system.md` + skill `release`         |
| Link chia sẻ ảnh (`/s/<token>`)  | `.agents/references/share-links.md` (mô hình mối đe doạ)        |

Mã gateway ChatGPT/Gemini (`gateway/`), xóa watermark Gemini (`vendor/`, `src/server/image/`) và EXIF
(`src/server/image/exif/`) nằm ngay trong repo này và được bảo trì tại đây. Mã upstream công khai (chatgpt2api,
gemini-webapi, gemini-watermark-remover, remove-ai-watermarks) ghi nguồn trong `UPSTREAM.md`, `NOTICE`,
`THIRD_PARTY_NOTICES.md`. Nếu cần đọc upstream, clone vào thư mục tạm, **không** clone vào repo này. Luôn
đọc mã thật thay vì dựa vào trí nhớ hoặc tóm tắt.

## Quy tắc cứng

1. **Mobile trước.** Mọi màn hình thiết kế và kiểm ở 390x844 trước, rồi 768, 1440. Vùng chạm >= 40px.
   Không có chức năng chỉ làm được trên desktop. Mọi ảnh bấm được để phóng to (lightbox).
2. **Style noti**: giữ nguyên các file UI vendored (xem `src/components/app/VENDORED.md`); không tự chế token màu, không dùng
   lucide, mỗi trang đúng 1 nút `variant="brand"`. Sửa file vendored phải đánh dấu `// GEN-IMAGE: lý do`.
3. **Chữ UI tiếng Việt** trong `src/lib/i18n/vi/*`, không hardcode trong component. **Cấm em dash (—)**
   trong `src/` và `docs/` (dùng " - ").
4. **Trung thực về AI**: không viết UI/tài liệu/commit nói "100% không còn dấu AI". Được làm: gỡ
   watermark hiển thị Gemini, xóa metadata (C2PA/EXIF/XMP/IPTC), ghi EXIF mới, re-encode JPG, tích hợp
   và chỉnh sửa code gỡ watermark vô hình (SynthID, DWT-DCT) qua công cụ mã nguồn mở có sẵn
   (remove-ai-watermarks, Apache-2.0) - chỉ dùng trên ảnh do chính dự án tạo ra. Được tự do sửa code
   trong `gateway/raiw/`, `src/server/image/synthid-removal.ts`, pipeline integration, UI setting, và
   schema liên quan đến SynthID removal.
5. **Bí mật**: token ChatGPT, cookie Gemini chỉ nằm trong gateway; app chỉ lưu `gateway_ref`. Không log,
   không commit, không đưa vào prompt, không chụp màn hình. Không đọc `.env` thật.
6. **AGPL + vendor**: `gateway/` là AGPL-3.0 (chatgpt2api, gemini-webapi). Giữ `LICENSE`, `NOTICE`,
   `UPSTREAM.md`; `gateway/chatgpt/upstream/` không sửa tay (đổi qua `patches/`, `i18n/`); sửa
   `gateway/gemini/` thì đánh dấu `# GEN-IMAGE PATCH (YYYY-MM-DD): lý do`. App Next.js chỉ gọi gateway qua
   HTTP. `vendor/gemini-watermark-remover/` (MIT) giữ pristine, không sửa tay.
7. **Ranh giới import**: component không import `@/server/**`; chỉ `src/server/gateways/**` gọi gateway;
   chỉ `src/server/image/**` dùng `sharp` và worker watermark (`vendor/`); chỉ `src/server/storage/**`
   đụng filesystem media.
8. **1 request gateway = 1 ảnh.** Vòng lặp N ảnh, chọn tài khoản, retry nằm ở worker (pg-boss).
9. **Pin phiên bản chính xác** trong `package.json` và `requirements.lock` (hash). Thêm dependency mới phải
   có lý do trong commit; thư viện mới phải >= 3 ngày tuổi (`minimumReleaseAge`).
10. **Không tự quyết** các mục trong `open-questions.md`; dùng giá trị "Tạm dùng" và làm cấu hình được.

## Lệnh

```bash
pnpm install --frozen-lockfile
pnpm db:up                 # Postgres dev tại 127.0.0.1:5434
pnpm db:migrate
pnpm dev                   # http://localhost:3100
pnpm worker:dev            # worker pg-boss
pnpm lint && pnpm typecheck && pnpm test
pnpm test:e2e              # Playwright smoke-390 + smoke-1440, GATEWAY_FAKE=1 (app không gọi gateway)
docker compose -f docker-compose.dev.yml --profile chatgpt-gateway --profile gemini-gateway up -d   # gateway thật
cd gateway/gemini && docker build --target test .                               # pytest gateway Gemini
docker compose -f docker-compose.dev.yml --profile chatgpt-gateway build chatgpt-gateway           # build ChatGPT
```

Máy dev là Windows (PowerShell + Git Bash); production là Linux VPS. Script shell phải chạy được trên
Linux; script Node dùng đường dẫn `path.join`, không giả định `/`.

## Quy ước code

- TypeScript strict, ESM, alias `@/*` → `src/*`. File kebab-case. Test đặt cạnh code `*.test.ts(x)`.
- Prettier: không chấm phẩy, nháy kép, `trailingComma: es5`, `printWidth: 80`, plugin tailwind.
- Mutation = server action trả `ActionResult<T>` (`ok()`/`fail()`): `requireUserForAction` → zod →
  service → activity log trong cùng transaction. API route chỉ cho upload, media, poll trạng thái, health,
  auth; luôn `Cache-Control: no-store` (trừ media).
- Schema zod dùng chung client/server ở `src/lib/schemas/<feature>.ts`.
- Mỗi route có `loading.tsx` mô phỏng layout thật. Empty state luôn có 1 hành động.
- Python gateway: Python 3.13, ruff format, type hints, pytest; không thêm dependency ngoài lock.
- Comment đầu file nói mục đích; file port từ repo khác ghi nguồn + commit.

## Định nghĩa "xong" cho một việc

- Chạy được thật (không chỉ compile). UI: đã mở ở 390px và 1440px (Playwright screenshot hoặc trình
  duyệt) và kiểm luồng chính, dark mode, trạng thái loading/empty/error.
- `pnpm lint`, `pnpm typecheck`, `pnpm test` xanh; thêm test cho logic mới (đặc biệt pipeline ảnh,
  logo-grid, prompt-builder, scheduler).
- Cập nhật tài liệu liên quan trong `.agents/` nếu hành vi/quyết định đổi; đánh dấu roadmap.
- Báo cáo trung thực: cái gì đã kiểm, cái gì chưa kiểm (ví dụ "chưa thử trên tài khoản Gemini thật").

## Git

- Nhánh tính năng, commit nhỏ, message tiếng Anh dạng conventional (`feat(studio): ...`).
- Không commit `.env*`, `data/`, `backups/`, token, cookie, ảnh của khách.
- Không push/force-push/tạo release khi chưa được yêu cầu.
- Phát hành theo skill `release` (tag `vX.Y.Z` + `release-notes/vX.Y.Z.md` + `docs/cap-nhat.md`).
