# Kiểm tra & cập nhật phiên bản

> Dành cho: agent code `src/server/updates/*`, `scripts/updater*.ts`, `src/components/app/app-version.tsx`,
> `src/components/overview/update-banner.tsx`, `src/components/settings/updates-*`.
> Mã thật: `src/server/updates/check.ts`, `service.ts`, `scripts/updater.ts`, `scripts/updater-run.ts`,
> `scripts/updater-core.ts`, `src/lib/update-types.ts`.
> Mô hình đã chọn: updater là container trong compose, nguồn phiên bản là GitHub Releases, ký cosign
> keyless (không dùng agent Python systemd trên host) vì cùng stack Node và đã có sẵn UI.

## Người dùng thấy gì ("ở ngoài màn hình")

1. **Sidebar footer** (desktop) / **Menu sheet** (mobile): khối `SidebarVersion`
   - Mọi người: "Phiên bản" + "Hiện tại vX.Y.Z".
   - Admin: thêm "Mới nhất" + badge "Có bản mới" (`bg-brand-red/12 text-brand-ink`) hoặc
     "Đã cập nhật" (`bg-success/12 text-success-strong`); bấm vào → `/settings/updates`.
   - `UpdateDot`: chấm đỏ trên avatar và tab Menu khi có bản mới (admin).
2. **Trang Tổng quan** (admin): thẻ `UpdateBanner` "Có bản cập nhật": "vX đã sẵn sàng (đang dùng vY)",
   3 dòng đầu release notes, "Xem tất cả", nút **"Để sau"** (ẩn 180 ngày cho bản đó, cookie) và
   **"Cập nhật ngay"** (`variant="default"`). Khi đang cập nhật, cùng thẻ hiện danh sách bước trực tiếp.
   Tự kích hoạt kiểm tra nếu kết quả cũ hơn 1 giờ.
3. **`/settings/updates`**: thẻ phiên bản, release notes, nút "Kiểm tra ngay", tiến trình, lịch sử 10 lần,
   lệnh cập nhật thủ công, trạng thái updater (online/offline).

Dữ liệu badge đọc từ DB (1 dòng `app_settings`), **không** gọi GitHub khi render trang.

## Kiểm tra bản mới

- Chỉ **worker** gọi GitHub: job pg-boss `update.check`, cron `25 */6 * * *`, và theo yêu cầu.
  Token `UPDATE_GITHUB_TOKEN` (repo private) **không** cấp cho container web.
- `GET https://api.github.com/repos/{UPDATE_REPO}/releases/latest` → nhận nếu không draft/prerelease và
  tag đúng `vX.Y.Z`; không thì lấy tag semver cao nhất từ `/tags?per_page=100`. Không đề xuất `-rc`.
- An toàn fetch: timeout 10s, tối đa 1 MB, chỉ theo redirect trong api.github.com, notes làm sạch thành
  text <= 4000 ký tự.
- Lưu `app_settings`: `update_latest {version,tag,publishedAt,notes,url,checkedAt}`, `update_check_error`,
  `updater_heartbeat {at,version,composeProject}`, `update_drain`, `worker_drained`.
- Phiên bản đang chạy: `APP_BUILD_VERSION` (bake vào image từ git tag), không có thì `package.json`.
- "Kiểm tra ngay" (admin, có rate limit): enqueue job, poll DB tối đa 15s.

## Cập nhật ngay (giao thức)

1. `UpdateConfirmDialog` bọc `ReauthDialog`: admin nhập lại mật khẩu (+ TOTP nếu bật 2FA) → server action
   `startUpdateAction({ targetVersion, password, code? })`.
2. `requestUpdate`: admin; target đúng semver; build hiện tại là release; target **bằng** `update_latest.version`
   lưu trên server (không tin chuỗi client); không có yêu cầu đang mở; heartbeat updater < 90s.
   Trong 1 transaction: hết hạn các yêu cầu pending > 10 phút, **insert `system_update_requests` pending**,
   ghi activity `system.update_requested`. Partial unique index: chỉ 1 yêu cầu mở.
3. Bảng `system_update_requests`: `id, from_version, target_version (CHECK semver), status
(pending|running|succeeded|failed|rolled_back), step, message (tiếng Việt, đã redact), log (<= 64KB, redact),
requested_by, created_at, started_at, finished_at, updated_at`.
4. **Web không bao giờ chạy docker.** Service `updater` (image `...-updater`, `dist/updater.mjs`):
   poll bảng mỗi 5s, heartbeat mỗi 30s, không mở cổng, mount `/var/run/docker.sock` + thư mục dự án,
   gọi `docker compose` bằng mảng argv (không shell string).
5. Các bước: `drain → backup → pull → migrate → restart → healthcheck`
   - **drain**: ghi `update_drain`; worker ngừng nhận job tạo ảnh mới, chờ job đang chạy xong
     (tối đa 5 phút) rồi ghi `worker_drained`. Job dở dang được đánh dấu để chạy lại sau cập nhật.
   - **backup**: `compose exec -T db pg_dump -Fc` → `backups/pre-update-*.dump` (ghi `.partial` rồi đổi tên),
     giữ 3 bản. **Không** sao lưu thư mục ảnh (lớn) - ảnh không bị migrate đụng tới.
   - **pull**: `docker pull image:target`, kiểm version bake trong image, **cosign verify** đúng workflow
     release của repo ở đúng tag.
   - **migrate**: `compose run --rm --no-deps -T migrate`.
   - **restart**: ghi `APP_VERSION=target` vào `.env` nguyên tử (giữ `.env.bak`), `compose up -d --no-deps
web worker chatgpt-gateway gemini-gateway` (liệt kê service tường minh, gateway chỉ khi có trong
     `COMPOSE_PROFILES`).
   - **healthcheck**: chờ các service healthy (`/api/health`, Gemini `/health`, ChatGPT `/v1/models` 401/200).
   - **rollback** (lỗi sau khi đổi): trả `APP_VERSION` cũ, restart, health-check → `rolled_back`. Rollback
     cũng lỗi → `failed` + chỉ file backup và lệnh `sudo gen-image restore`.
   - Lỗi trước khi đổi → `failed` + "Phiên bản đang chạy không bị ảnh hưởng."
   - Nhãn bước (tiếng Việt): "Tạm dừng tạo ảnh mới", "Sao lưu cơ sở dữ liệu", "Tải bản mới",
     "Cập nhật cơ sở dữ liệu", "Khởi động lại ứng dụng", "Kiểm tra hoạt động", "Quay về bản cũ".
6. Tiến trình: `GET /api/updates/status` (401 chưa đăng nhập, **404** với staff, 503 DB lỗi), poll 2.5s
   khi đang chạy, 30s khi rảnh (chỉ khi tab hiển thị). Lỗi mạng/502/503 = "Đang kết nối lại", không
   phải lỗi. Khi `current` đổi hoặc thành công → reload sau 1.5s.
   Kiểu `UpdateStatus = { current, source, currentIsRelease, latest, hasUpdate, checkError,
updater:{online,lastSeenAt,version}, active, history[<=10], blockReason, serverTime }`.
7. Quyền: **chỉ admin** + xác thực lại. Updater offline → hiện lệnh thủ công.
8. Updater không tạo / gỡ container gateway: tài khoản Gemini là cookie dán vào một gateway `gemini-gateway`
   (`.agents/references/gateway-gemini.md`).

## Phát hành (release)

- Image raiw (gỡ SynthID, cần GPU) **không** phát hành (chủ dự án 2026-12-10: VPS không có GPU); máy GPU tự build.
- Tag `vX.Y.Z` → workflow `docker.yml` build multi-arch (amd64 + arm64) 4 image: app (kèm worker),
  updater, `gateway-chatgpt`, `gateway-gemini`, lên `ghcr.io/<owner>/<repo>[-updater|-gateway-chatgpt|-gateway-gemini]`; ký cosign keyless
  (GitHub OIDC); `gh release create $TAG --notes-file release-notes/$TAG.md`.
- `release-notes/vX.Y.Z.md` là **text thuần** (app hiển thị escaped, lấy 3 dòng đầu):
  ```
  <Tên sản phẩm> by noti.vn - phiên bản X.Y.Z
  <1 câu tóm tắt>

  TÍNH NĂNG
  - ...
  THAY ĐỔI
  - ...
  SỬA LỖI
  - ...
  CÁCH CẬP NHẬT
  - Bấm Cập nhật ngay trên trang Tổng quan. Có/không cần thêm biến .env. Có/không migration. Quay về bản cũ an toàn/không.
  ```
- `docs/cap-nhat.md` thêm mục `## Lên bản X.Y.Z (...)` tương ứng.
- Repo đích & image (chủ dự án chốt 2026-12-10): `notivn/gen-image-noti`, `ghcr.io/notivn/gen-image-noti`.
  `UPDATE_REPO` bỏ trống = repo này (`DEFAULT_UPDATE_REPO` trong `src/server/updates/check.ts`), `none` = tắt.
  Repo private lúc phát triển, mở public khi deploy: package GHCR phải đổi sang Public riêng (không tự theo repo).
- Phát hành bằng `pnpm release X.Y.Z` (`scripts/release.mjs`): kiểm tra main sạch, tag chưa dùng, có
  release-notes + mục cap-nhat, tăng version, commit, tag, push main + tag.

## Cài đặt / deploy (`install.sh`)

- Một dòng: `curl -fsSL https://raw.githubusercontent.com/notivn/gen-image-noti/main/install.sh | sudo bash`.
  Script nằm ngay trong repo chính (repo public, không cần repo cài đặt riêng).
- Hỏi qua `/dev/tty` khi thiếu cờ: tên miền, email, bật gateway ChatGPT / Gemini. `--yes` để không hỏi.
- Bảng kiểm tra máy, cài Docker, swap `/swapfile-gen-image` khi RAM < 4 GB, mở ufw 80/443, kiểm DNS so với IP
  công khai, token chỉ hỏi khi repo còn private. Không build image trên VPS, không cập nhật theo nhánh.
- Chạy lại trên máy đã cài = sửa file của đúng bản đang chạy (giữ `.env`); lên bản mới qua nút trên web.
  `sudo gen-image setup-key`, `sudo gen-image reinstall`.
