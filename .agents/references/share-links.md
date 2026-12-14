# Link chia sẻ ảnh (share links): thiết kế + mô hình mối đe doạ

Tính năng: product.md §4.4b. Mã: `src/server/share/*`, `src/server/services/share-links.ts`,
`src/server/actions/share-links.ts` + `share-public.ts`, `src/app/s/[token]/*`, `src/app/(dashboard)/library/shares/*`,
`src/components/share-links/*`. Bảng `share_links` (migration `0010_share_links.sql`).

## 1. Mô hình dữ liệu

```
share_links(id uuid v7,
            item_id  → generation_items ON DELETE CASCADE,
            batch_id → generation_batches ON DELETE CASCADE,
            created_by → user ON DELETE CASCADE,
            token_hash char(64) UNIQUE        -- sha256 hex của token, chỉ thứ này dùng để tra cứu
            token_enc text null               -- token niêm phong AES-256-GCM (ENCRYPTION_KEYS), aad = token_hash
            mode 'account'|'public'|'password',
            password_hash text null           -- scrypt; CHECK (mode='password') = (password_hash is not null)
            access_version int default 1      -- tăng khi đổi chế độ / đặt mật khẩu mới / thu hồi
            allow_download bool default true,
            expires_at null (null = không hết hạn), revoked_at null, revoked_by → user SET NULL,
            view_count int >= 0, last_viewed_at, created_at, updated_at)
```

- Link luôn trỏ tới **ảnh hiện tại** của item (`library.currentOutputs`: bản "Chèn logo" mới nhất nếu có), không
  trỏ tới asset cố định. Chỉ phục vụ asset `kind='output'`, `image/jpeg`, chưa xoá (không bao giờ master/raw/thumb).
- Tối đa 20 link chưa thu hồi mỗi ảnh; tạo tối đa 60 link / 10 phút / người.

## 2. Route và action

| Bề mặt                                      | Ai gọi       | Kiểm tra                                                                                  |
| ------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------- |
| `GET /s/<token>` (trang)                    | bất kỳ ai    | `checkShareAccess` mỗi lần: gone → 404, login → `/login?next=/s/<token>`, password → form |
| `POST /s/<token>` (`unlockShareLinkAction`) | bất kỳ ai    | token đúng dạng, rate limit, scrypt, đặt cookie mở khoá                                   |
| `GET/HEAD /s/<token>/image[?download=1]`    | bất kỳ ai    | kiểm lại y hệt trang; mọi từ chối = 404 rỗng                                              |
| `createShareLinkAction`                     | đã đăng nhập | `requireUserForAction` → zod → `requireManagedItems` (chủ lô hoặc admin), ảnh xong        |
| `update/revoke/deleteShareLinkAction`       | đã đăng nhập | người tạo link hoặc admin; người khác nhận `not_found` (không lộ link tồn tại)            |
| `listItemShareLinksAction`                  | đã đăng nhập | quản lý được ảnh; staff chỉ thấy link mình tạo                                            |
| `/library/shares` (trang quản lý)           | đã đăng nhập | staff: link mình tạo; admin: mọi link                                                     |

`/api/media/<assetId>` (có kiểm phiên) **không bao giờ** được đưa ra phía công khai; trang công khai không chứa asset
id, item id, batch id, tên lô, tên người tạo, prompt hay EXIF nội bộ.

## 3. Quyết định truy cập (`src/server/share/access.ts`, hàm thuần)

Thứ tự: link không tồn tại / đã thu hồi / hết hạn (`expires_at <= now`) / lô đã xoá / ảnh không còn `done` / không còn
file JPG / người tạo bị khoá → **gone** (trước khi xét chế độ). Sau đó: `public` → ok; `account` → ok nếu có phiên,
không thì login; `password` → ok nếu cookie mở khoá hợp lệ (phiên đăng nhập KHÔNG thay mật khẩu), không thì password;
chế độ lạ → gone. Test vét cạn 384 trạng thái × 4 kiểu người xem.

## 4. Biện pháp bảo mật và cách kiểm

| #   | Mối đe doạ                                | Biện pháp                                                                                                                                                                                                                                                                           | Test                                                     |
| --- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 1   | Đoán / dò token                           | 32 byte `crypto.randomBytes` (256 bit), base64url 43 ký tự; regex chặt trước khi tra DB                                                                                                                                                                                             | `token.test.ts`                                          |
| 2   | Lộ DB / backup → mở được link             | chỉ lưu `sha256(token)` (unique index); bản sao để "Sao chép lại" niêm phong AES-256-GCM bằng `ENCRYPTION_KEYS`, aad = hash, mở xong kiểm lại hash; thiếu khoá → không lưu bản sao (link chỉ hiện 1 lần lúc tạo)                                                                    | `secret-box.test.ts`, `share-links.test.ts`              |
| 3   | Dò mật khẩu                               | scrypt N=16384 r=8 p=1, salt 16 byte, so sánh `timingSafeEqual`, NFC; 8-128 ký tự; không log / trả về; giới hạn 10 lần / 15 phút / (link + IP) và 30 lần / 15 phút / link (mọi IP), đếm TRƯỚC khi chạy KDF                                                                          | `password.test.ts`, `share-links.test.ts`                |
| 4   | IP giả                                    | IP = hop đầu `X-Forwarded-For`, Caddy GHI ĐÈ header bằng địa chỉ kết nối; trần theo link chặn cả khi IP bị giả                                                                                                                                                                      | `share-links.test.ts` (per-link cap)                     |
| 5   | Giả / sửa cookie mở khoá                  | `gi_share_unlock`: `linkId.version.exp.HMAC-SHA256` (khoá HKDF từ `BETTER_AUTH_SECRET`), HttpOnly, Secure khi base URL https, SameSite=Lax, `Path=/s/<token>`, tối đa 12 giờ và không quá hạn link; đổi mật khẩu / đổi chế độ / thu hồi → tăng `access_version` → cookie cũ vô hiệu | `unlock-cookie.test.ts`, `share-links.test.ts`           |
| 6   | Open redirect                             | chế độ account chuyển tới `/login?next=` + đường dẫn tương đối `/s/<token>` cố định (trang login đã lọc `next` chỉ cho đường dẫn nội bộ)                                                                                                                                            | e2e `share-links-flow.spec.ts`                           |
| 7   | Link sống sau khi thu hồi / hết hạn / xoá | mọi request trang và ảnh đọc lại DB; `no-store`; xoá ảnh → FK cascade; xoá lô (soft) → gone; ban người tạo → gone                                                                                                                                                                   | `access.test.ts`, `share-links.test.ts`, e2e             |
| 8   | Oracle tồn tại link                       | mọi trường hợp không hợp lệ là cùng một 404 chung (trang `not-found` chung, ảnh 404 rỗng); unlock trên link public / chết trả cùng "gone"                                                                                                                                           | e2e + curl                                               |
| 9   | Rò token qua log / nhật ký                | `activity_log` chỉ ghi id link, item, chế độ, hạn (không token, không mật khẩu); `redact.ts` che `/s/<token>` (cả `%2F`); Caddy che `request>uri` của `/s/…`                                                                                                                        | `redact.test.ts`, `share-links.test.ts`                  |
| 10  | Rò token qua Referer / chỉ mục            | `Referrer-Policy: no-referrer` (Next + Caddy handle riêng cho `/s/*`), `X-Robots-Tag: noindex…`, meta robots noindex, không og:image                                                                                                                                                | curl                                                     |
| 11  | XSS / nhúng trang                         | CSP riêng cho `/s/*`: `default-src 'none'`, chỉ `'self'`, `base-uri 'none'`, `frame-ancestors 'none'`, `form-action 'self'`; COOP same-origin; X-Frame-Options DENY (Caddy)                                                                                                         | curl                                                     |
| 12  | MIME sniffing / tên file độc              | ảnh: `Content-Type: image/jpeg`, `nosniff`, `Content-Disposition` inline / attachment với tên khớp `IMG_YYYYMMDD_HHMMSS.jpg` hoặc `image.jpg`; CORP same-origin; Range bị bỏ qua (200 đầy đủ, `Accept-Ranges: none`)                                                                | `token.test.ts`, curl                                    |
| 13  | CSRF                                      | mọi thay đổi là server action (Next kiểm Origin); unlock chỉ đặt cookie cho chính link                                                                                                                                                                                              | (Next)                                                   |
| 14  | Leo quyền giữa nhân viên                  | tạo: `requireManagedItems`; sửa / thu hồi / xoá: người tạo hoặc admin, người khác `not_found`; action kiểm lại mọi thứ, không tin client                                                                                                                                            | `share-links.test.ts`                                    |
| 15  | Proxy chặn / lộ route                     | `src/proxy.ts` bỏ qua `/s/` (trang tự kiểm), các route khác giữ nguyên                                                                                                                                                                                                              | e2e (ẩn danh xem được public, không vào được `/library`) |

## 5. Đánh đổi đã chọn

- **Khoá theo link (30 lần / 15 phút)**: kẻ xấu có thể làm người xem thật tạm thời không nhập được mật khẩu (DoS nhẹ).
  Chấp nhận để chặn dò mật khẩu khi X-Forwarded-For bị giả trong mạng nội bộ.
- **Chế độ account** dùng `getSession` (mọi người đăng nhập, kể cả chưa bật 2FA) để tránh vòng lặp chuyển hướng.
- **Đếm lượt xem** chỉ ở lần tải trang (không đếm request ảnh), không chống bot đếm.
- **Ảnh hiện tại** thay vì ảnh cố định: chèn logo sau khi chia sẻ thì người xem thấy bản có logo.
- Không có `og:image` (link dán vào chat không có ảnh xem trước) để ảnh không lọt sang máy chủ bên thứ ba.
- `ENCRYPTION_KEYS` thiếu / xoay mất khoá cũ → danh sách không sao chép lại được link (link vẫn chạy).
