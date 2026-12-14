---
name: noti-ui
description: Build or change any page, component, form, dialog, gallery or mobile layout in this project in the noti.vn style (Tailwind v4 + shadcn radix-maia + hugeicons, mobile-first, Vietnamese copy). Use before writing or restyling UI code.
---

# noti-ui

Làm UI đúng style noti và tốt trên điện thoại.

## Trước khi viết code

1. Đọc `.agents/references/noti-design-system.md` và mục liên quan trong `.agents/specs/product.md`.
2. Kiểm `src/components/ui` và `src/components/app` đã có khối cần dùng chưa (PageHeader, EmptyState,
   SegmentedControl, Stepper, ConfirmDialog, FormLayout, DataTable...). Dùng lại, không viết mới.
3. File vendored (danh sách ở `src/components/app/VENDORED.md`) giữ nguyên byte; sửa thì đánh dấu
   `// GEN-IMAGE: lý do`.

## Khi viết

- Mobile trước: viết class cho 390px, thêm `sm:`/`md:`/`lg:` cho màn lớn. Không dùng `hidden md:block` để
  giấu chức năng khỏi mobile; chỉ đổi cách trình bày.
- Vùng chạm >= 40px (`pointer-coarse:h-10`), nút chính 44px. Input chữ 16px trên mobile.
- 1 nút `variant="brand"` mỗi trang (PageHeader hoặc thanh dính đáy trang Tạo ảnh).
- Dialog dùng `ui/dialog` (tự thành bottom sheet trên mobile). Danh sách hành động dài trên mobile: `Sheet`
  hoặc `DropdownMenu`.
- Thanh hành động dính đáy: `sticky bottom-[var(--app-bottom-offset)]` + `pb-[env(safe-area-inset-bottom)]`,
  nền `glass-strong`.
- Ảnh: luôn bọc trong nút mở lightbox dùng chung (`src/components/lightbox`), có `alt` tiếng Việt,
  `loading="lazy"` cho lưới, thumbnail webp, `aspect-*` cố định để không giật layout.
- Icon: `<HugeiconsIcon icon={...} strokeWidth={2} aria-hidden />`. Không lucide.
- Màu: chỉ token (`bg-brand-red/10`, `text-brand-ink`, `text-muted-foreground`, `bg-success/12 text-success-strong`...).
- Chữ: thêm vào `src/lib/i18n/vi/<feature>.ts`; không em dash; xưng "bạn"; động từ đứng đầu.
- Trạng thái đủ 4 loại: loading (Skeleton giống layout thật), empty (EmptyState + 1 hành động),
  error (nói chuyện gì + làm gì tiếp, có "Thử lại"), success (toast ngắn).
- Form: react-hook-form + zod schema dùng chung; lỗi hiện dưới field; nút submit có trạng thái đang gửi.
- Dark mode + reduced-motion/transparency phải ổn.

## Kiểm sau khi viết

Chạy skill `verify-mobile` (hoặc tự mở trang ở 390x844 và 1440x900, chụp màn hình, xem cả dark mode).
Với thay đổi lớn: nhờ một lượt rà UX/mobile riêng (chỉ đọc, ví dụ subagent `ux-reviewer` nếu công cụ có).
