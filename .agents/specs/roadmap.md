# Lộ trình triển khai

> Dành cho: agent nhận việc code. Làm theo thứ tự giai đoạn; mỗi giai đoạn xong phải chạy được, có test,
> và được chủ dự án xác nhận trước khi sang giai đoạn sau. **Chỉ bắt đầu code khi chủ dự án nói "code".**
> Đánh dấu `[x]` khi xong (sửa file này trong cùng commit).

## Giai đoạn 0 - Khung dự án

- [x] `git init`, `.gitignore` (gồm `.env*`, `data/`, `backups/`, `.claude/settings.local.json`, `node_modules`, `dist`).
- [x] Scaffold Next.js: copy nguyên các file vendored (xem `noti-design-system.md`), `package.json`
      (pin bản chính xác), `pnpm-workspace.yaml`, tsconfig, eslint (ranh giới import), prettier, vitest, playwright.
- [x] `docker-compose.dev.yml` (Postgres 127.0.0.1:5434), `src/server/env.ts`, drizzle + migration đầu.
- [x] Better Auth: `/setup` (SETUP_TOKEN), `/login`, 2FA, vai trò admin/staff, guard.
- [x] App shell: sidebar + topbar + bottom tab + Menu sheet, i18n `vi`, test no-em-dash.
- [x] Trang trống có `loading.tsx` cho: Tổng quan, Tạo ảnh, Thư viện, Kho, Cài đặt.

## Giai đoạn 1 - Gateway (xem `gateway-*.md`)

- [x] `gateway/gemini/`: đưa gateway FastAPI có sẵn vào + LICENSE/NOTICE/UPSTREAM.md; patch `/v1/images/edits`
      (ảnh tham chiếu, đuôi thật, 422 khi không ra ảnh, `delete_chat` khi không tạm thời) + pytest stage `test`.
- [x] `gateway/chatgpt/`: vendor chatgpt2api (upstream pristine 3.2.2 + i18n + Dockerfile).
- [x] Compose service `chatgpt-gateway`, `gemini-gateway` (profile, mạng `ai`, `${VAR:-}`, cổng host 33343/22242).
- [x] `src/server/gateways/*`: client chung `/v1/images/edits`, ánh xạ lỗi, `gateway-zh` (dịch tiếng Trung),
      fake (`GATEWAY_FAKE=1`), tests.
- [x] `/settings/ai-accounts`: ChatGPT (OAuth / dán token, danh sách, gia hạn, xóa, model, bật ẩn chat ảnh);
      Gemini (trạng thái instance, dán cookie, kết nối lại, token extension). Xác thực lại + ô xác nhận rủi ro.
- [x] Nhiều tài khoản Gemini: dán cookie vào một gateway `gemini-gateway` (bỏ cách 1 container / tài khoản
      do updater tạo). Trang Tài khoản AI: nút "Thêm kết nối" (ChatGPT / Gemini), không hiện sẵn khung trống.
      _Chưa thử với cookie Google thật._
- [ ] Thử thật 1 ảnh mỗi provider khi chủ dự án cấp tài khoản; ghi kết quả vào mục "Cần kiểm" của tài liệu.
      _Chưa làm: mới chạy với `GATEWAY_FAKE=1` và gateway thật không có tài khoản (build + pytest + health)._
- [ ] (Sau khi kiểm thật) `gateway/chatgpt/patches/`: history_and_training_disabled ảnh, ẩn chat thất bại.

## Giai đoạn 2 - Pipeline ảnh

- [x] `vendor/gemini-watermark-remover/` + `vendor/watermark-worker.mjs` (kiểm upstream mới hơn).
- [x] `src/server/image/*`: watermark (worker_threads, fail-open, gate), master PNG, JPG, EXIF ngẫu nhiên
      (port exif-writer + camera-profiles + strip-metadata), thumbnail, verify + test ground-truth + fixtures.
- [x] Media store + `/api/media/[assetId]` có kiểm quyền + `/api/uploads`.

## Giai đoạn 3 - Tạo ảnh Feedback

- [x] Prompt mẫu (CRUD admin, revisions, seed), Kho → Prompt mẫu (nay ở Quản trị → Prompt mẫu).
- [x] pg-boss worker `generate-item`, scheduler tài khoản, retry/phân loại lỗi.
- [x] `/studio` chế độ Feedback (mobile trước), `/library`, `/library/[batchId]` với tiến độ trực tiếp.
- [x] Lightbox dùng chung, tải 1 ảnh / zip, Web Share trên mobile.

## Giai đoạn 4 - Ghép UGC + Bút tô

- [x] `MaskPainter` (touch, zoom/pan 2 ngón, undo/redo) + tests tương tác.
- [x] Kho → Nhân vật; `/studio` chế độ Ghép UGC; prompt-builder ảnh highlight + crop.
- [x] Nhiều sản phẩm (1-6, bắt buộc tô từng ảnh khi >= 2, tên tuỳ chọn), bảng `generation_batch_products`
      (migration 0013), mỗi sản phẩm 1 ảnh `focus`, tối đa 8 ảnh tham chiếu; e2e `multi-product-flow.spec.ts`.
- [ ] Thử thật Ghép UGC nhiều sản phẩm (3-6 ảnh) trên tài khoản Gemini và ChatGPT: giữ đúng từng món không.

## Giai đoạn 5 - Logo

- [x] `src/lib/logo-grid.ts` + tests; Kho → Logo (lưới 6x6, opacity, scale); áp logo lúc tạo và sau khi tạo
      (output_versions); preview khớp file.
- [x] Đặt logo tự do (kéo / bấm / phím mũi tên / căn nhanh, bắt dính tâm ô, đường lưới, chính giữa), preset cũ
      giữ vị trí cũ (migration 0009); e2e `tests/e2e/logo-flow.spec.ts`.

## Giai đoạn 6 - Cập nhật phiên bản & vận hành

- [x] `update.check`, `SidebarVersion`, `UpdateBanner`, `/settings/updates`, `scripts/updater*`, bảng
      `system_update_requests`, reauth.
- [x] Dockerfile app/updater, `docker-compose.yml` production, Caddy, backup, installer 1 dòng, CLI host.
- [x] Workflow CI + release (multi-arch, cosign), `release-notes/v0.1.0.md`, `docs/*` hướng dẫn.
      _Workflow chưa chạy trên GitHub (chưa push); updater chưa thử trên VPS thật._

## Giai đoạn 7 - Hoàn thiện

- [ ] E2E đầy đủ ở 390 + 1440, Lighthouse mobile (Performance >= 85, Accessibility >= 95).
      _2026-12-09: E2E 30/30 (setup + smoke 390/1440 + luồng Tạo ảnh → lightbox → zip). Lighthouse mobile
      Accessibility 100 ở Tổng quan, Tạo ảnh, Thư viện, Kho, Tài khoản AI, /setup. Chưa có điểm Performance
      Lighthouse (công cụ đo chỉ có trace): /studio LCP 3,7 s, CLS 0 ở CPU 4x + Slow 4G trên máy dev có
      antivirus chèn script. Cần đo lại trên VPS thật._
- [x] Rà soát bảo mật (`/security-review`), rà soát UX mobile (subagent `ux-reviewer`).
      _Không có lỗi nghiêm trọng/cao; đã sửa các mục trung bình/thấp. Còn mở: L6 (khoá API gateway Gemini mặc
      định rỗng, chỉ nghe trong mạng nội bộ docker), L8 (GHCR cần token classic)._
- [x] Nhãn nhân vật (danh mục + tích chọn + lọc), tìm / lọc nhân vật và prompt mẫu ở Tạo ảnh, thư viện 54
      prompt mẫu có nhãn. _2026-12-10: unit + e2e `tag-flow.spec.ts` ở 390/1440. Chưa tạo ảnh thật từ các
      prompt mới với ChatGPT/Gemini._
- [x] Kho → Ảnh nền (nhiều góc chụp, nhãn, lọc) + mục Ảnh nền tuỳ chọn ở Tạo ảnh (gửi ảnh nền làm ảnh tham
      chiếu thứ 3/4, tối đa 3 ảnh). _2026-12-10: unit + e2e `background-flow.spec.ts` ở 390/1440 (gateway giả).
      Chưa thử với ChatGPT/Gemini thật xem AI giữ đúng bối cảnh tới đâu._
- [x] Bố cục Tạo ảnh kiểu phần mềm sửa ảnh, 3 cột từ 1280px (ảnh | Thành phần + Mô tả | Xuất ảnh), giống nhau
      ở 2 chế độ + gắn sao Prompt mẫu theo từng tài khoản (mẫu gắn sao lên đầu). _2026-12-10: unit + e2e
      `studio-flow.spec.ts` ở 390/1440, sáng/tối. Chưa nhờ `ux-reviewer` rà lại._
- [x] Đồng bộ giao diện mọi trang theo Tạo ảnh (khung `Panel` / `Inspector` dùng chung): Tổng quan, Thư viện,
      trang lô, Kho (4 tab + sửa prompt mẫu + sửa logo), Tài khoản AI, Xử lý ảnh, Người dùng, Cập nhật, Tài
      khoản. Màn rộng dùng hết bề ngang (cột lọc dính bên trái, cột tóm tắt / lưu dính bên phải). _2026-12-10:
      e2e 42/42 + ảnh chụp từng trang ở 390/1440/1920/2560, sáng/tối (gateway giả). Chưa nhờ `ux-reviewer`
      rà trên trình duyệt thật._
- [x] 6 nhân vật mẫu cài sẵn cho bản cài mới (`seed/characters/`, `src/server/seed/characters-seed.ts`, 1 lần,
      không thêm lại nhân vật mẫu đã xoá). _2026-12-10: unit + DB test. "Dáng nam 1" chỉ có ảnh đại diện (6 ảnh dáng
      phụ của bản dev không còn file trên máy)._
- [x] Quản trị → Prompt mẫu (`/settings/prompts`, chỉ admin): danh sách + lọc, sao theo tài khoản (nhóm "Đã gắn
      sao", lọc "Chỉ mẫu gắn sao"), công tắc bật/tắt, menu Sửa / Chạy thử / Nhân bản / Xoá; trình sửa chuyển sang
      `/settings/prompts/new|[id]` (sao cạnh tiêu đề); Kho bỏ tab Prompt mẫu; link cũ chuyển hướng.
      _2026-12-10: typecheck + lint + unit. Chưa chạy e2e (smoke đã đổi sang `/settings/prompts`)._
- [x] Trang Hướng dẫn (`/guide`): 6 bước theo thứ tự chủ dự án chọn (tạo nhân vật mẫu trước để đồng nhất khuôn
      mặt và dáng người; ảnh nền khi cần đồng bộ bối cảnh; prompt mẫu + sao; tạo ảnh; thư viện; logo), trạng thái
      từng bước lấy từ DB (`guideProgress`), cột tiến độ dính bên phải (lg+) với nút brand = bước nên làm tiếp,
      phần quản trị (admin) và câu hỏi thường gặp. Checklist Tổng quan đổi theo cùng thứ tự, Bắt đầu nhanh có
      dòng "Xem hướng dẫn". _2026-12-10: typecheck + lint + unit/DB test. Chưa chạy e2e (đã thêm `/guide` vào
      smoke), chưa chụp màn hình 390/1440; cần thêm mục Hướng dẫn vào menu (`src/lib/nav.ts`)._
- [x] Link chia sẻ ảnh (product.md §4.4b): tạo link từ menu ảnh / lightbox (Người có tài khoản / Công khai / Cần mật
      khẩu + thời hạn 5 phút-365 ngày), trang `/s/<token>` tối giản, trang quản lý `/library/shares` (sao chép, sửa,
      thu hồi, xoá; staff thấy link mình, admin thấy tất cả). Mô hình mối đe doạ: `.agents/references/share-links.md`.
      _2026-12-10: unit + DB test (token, scrypt, cookie, quyết định truy cập vét cạn, quyền, thu hồi / xoá / hết
      hạn / xoá lô, rate limit) + e2e `share-links-flow.spec.ts`. Chưa thử sau Caddy thật trên VPS (log che token,
      X-Forwarded-For)._
