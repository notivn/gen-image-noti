# Noti design system

> Dành cho: mọi agent làm UI. Đọc file này TRƯỚC khi viết component.
> Các file giao diện gốc của noti.vn đã nằm trong repo này (vendored), dùng lại, không tự viết lại:
> `src/app/globals.css`, `src/app/fonts.ts`, `components.json`, `.prettierrc`, `.prettierignore`,
> `postcss.config.mjs`, `src/components/ui/*` (44 file), `src/components/app/*`, `public/brand/*`,
> `src/lib/utils.ts`, `src/lib/text-safety.ts`, `src/lib/no-em-dash.test.ts`.
> Mọi chỗ sửa trong file vendored đánh dấu `// GEN-IMAGE: lý do` và ghi vào `src/components/app/VENDORED.md`.

## Thương hiệu & màu

- Đỏ brand `#ED3C47` = `oklch(0.627 0.212 22.8)`; cam brand `#F26A1B` = `oklch(0.682 0.186 44.8)`.
  Dùng cho logo, điểm nhấn, biểu đồ. **Không** làm nền cho chữ trắng.
- Nút chính: gradient `--primary-from oklch(0.576 0.201 22.9)` → `--primary-to oklch(0.581 0.176 40)`.
- Nền ấm (hue 30). Light: `--background oklch(0.985 0.004 30)`, `--foreground oklch(0.2 0.006 30)`,
  `--card` trắng, `--muted oklch(0.962 0.006 30)`, `--muted-foreground oklch(0.505 0.014 30)`,
  `--border oklch(0.915 0.008 30)`, `--ring var(--brand-red)`, `--radius 0.75rem`.
- Dark: `--background oklch(0.16 0.01 30)`, `--card oklch(0.205 0.01 30)`, `--border oklch(1 0 0 / 10%)`.
- Trạng thái: `success`, `warning`, `info`, `destructive`. Màu đặc cho chấm/icon/nền; biến thể `*-strong`
  cho **chữ trên nền tô nhạt** (đạt AA).
- `--brand-ink` (light `oklch(0.52 0.19 24)`, dark `oklch(0.76 0.14 28)`) cho chữ/nhãn mang màu brand.
- Không tự thêm màu hex mới. Thiếu màu thì dùng token có sẵn.

## Typography

- `Inter` (subset latin + vietnamese) `--font-sans`; `Geist_Mono` `--font-mono`.
- `<html lang="vi" className="font-sans antialiased">`. Viewport `themeColor` light `#fcfaf9`,
  dark `#141010`, `viewportFit: "cover"`.
- Tiêu đề trang: `h1.text-2xl.leading-8.font-semibold.tracking-tight.text-balance`.
- Số liệu: `tabular-nums`.

## Glass

- `glass` / `glass-strong` (utility trong globals.css) **chỉ** cho "khung": topbar, sidebar, menu, dialog,
  thẻ KPI, thẻ đăng nhập, thanh tab dưới (mobile). Không lồng glass trong glass.
- Nền body có 2 vệt gradient đỏ (trái trên) và cam (phải trên).
- Tôn trọng `prefers-reduced-transparency`, `html[data-transparency="reduced"]`.

## Thư viện component

- shadcn style `radix-maia`, base color `neutral`, package **`radix-ui`** (gộp), icon **hugeicons**
  (`@hugeicons/react` + `@hugeicons/core-free-icons`). **Không dùng lucide.**
- Cách dùng icon: `<HugeiconsIcon icon={XIcon} strokeWidth={2} aria-hidden />`.
- `cn` import từ package npm `cn` (theo bản vendored).
- Primitive có sẵn: accordion, alert, alert-dialog, avatar, badge, breadcrumb, button, button-group,
  calendar, card, chart, checkbox, collapsible, command, dialog, drawer, dropdown-menu, empty, field,
  hover-card, input, input-group, input-otp, item, kbd, label, popover, progress, radio-group,
  scroll-area, select, separator, sheet, sidebar, skeleton, sonner, spinner, switch, table, tabs,
  textarea, toggle, toggle-group, tooltip.
- Khối dùng chung (`src/components/app/`): `AppShell`, `PageHeader`, `EmptyState`, `GlassCard`, `KpiCard`,
  `ConfirmDialog`, `ContextualSaveBar`, `DataTable`, `FilterBar`, `SegmentedControl`, `Stepper`,
  `StatusBadge`, `CopyField`, `HelpPanel`/`PageGuide`, `FormLayout` (`FieldGroup`, `FieldGrid`),
  `BrandLogo`, `BrandMark`, `SidebarVersion`, `UpdateDot`.

## Quy tắc component

- **Button**: pill `rounded-4xl`, `h-9` (sm `h-8`, lg `h-10`). Biến thể `brand` (gradient + glow).
  **Mỗi trang đúng 1 nút `brand`**, đặt ở `PageHeader.primaryAction` (hoặc thanh hành động dính đáy
  trên mobile ở trang Tạo ảnh). Nút khác: `default`, `outline`, `ghost`, `destructive`.
- **Card**: `rounded-2xl bg-card ring-1 ring-foreground/10`, padding 16px mobile / 20px từ `lg`.
- **Input**: `h-10 rounded-xl`, focus ring 3px `ring/20`.
- **Skeleton**: `rounded-xl bg-foreground/[0.07]`. Mỗi route có `loading.tsx` mô phỏng đúng layout thật. Ngoại lệ: route phải trả HTTP 404 thật (ví dụ `/setup` sau khi đã có người dùng) không có `loading.tsx`, vì Suspense stream status 200 trước khi `notFound()` chạy.
- **Dialog**: 1 component cho cả 2 màn: dưới `sm` là bottom sheet `rounded-t-3xl` + safe-area; từ `sm`
  là dialog giữa `sm:max-w-md sm:rounded-4xl`.
- **Vùng chạm**: tối thiểu 40px (`pointer-coarse:size-10`, `pointer-coarse:h-10`). Mục tiêu 44px cho
  nút chính trên mobile.
- **Toast**: `sonner`, `<Toaster position="bottom-center" richColors />`, có `mobileOffset` trên thanh tab.
- **Form**: react-hook-form + `zodResolver(schema từ @/lib/schemas/<feature>)`; `<Controller>` →
  `<Field data-invalid>` → `<FieldLabel>` / input / `<FieldError>`; gọi server action → toast.
- **Upload dropzone** (mẫu theo noti.vn design system):
  `rounded-2xl border border-dashed px-4 py-6 text-center`; kéo vào: `border-primary bg-primary/5`;
  nghỉ: `border-border bg-muted/30`; icon tile `size-10 rounded-xl bg-brand-red/10 text-brand-ink`
  `CloudUploadIcon`; nút thật mở `<input type="file" className="sr-only">`.
- **EmptyState**: icon tile `size-12 rounded-2xl bg-brand-red/10 text-brand-ink`, tiêu đề, 1 câu, 1 hành động.

## Bố cục trang (theo trang Tạo ảnh, áp dụng cho mọi trang dashboard - chủ dự án 2026-12-10)

Khung dùng chung ở `src/components/app/panel.tsx`; không tự dựng lại card header bằng tay.

- **`Panel`**: card có **dải tiêu đề** (`border-b px-4 py-3 lg:px-5`; tiêu đề `text-base font-semibold`, gợi ý
  1 dòng `text-[13px] text-muted-foreground`, `aside` bên phải cho badge / nút nhỏ / số đếm), thân
  `p-4 lg:p-5`, `footer` tuỳ chọn có viền trên. Danh sách tràn viền: `bodyClassName="p-0"`.
  `PanelHeader` dùng riêng khi thân card tự dựng (khung ảnh của Tạo ảnh).
- **`PanelRow`**: 1 dòng danh sách kiểu ô "Thành phần" của Tạo ảnh: ô icon / ảnh nhỏ 48px, nhãn nhỏ,
  tên đậm, dòng phụ, nút cuối dòng.
- **`Inspector`**: cột phải của trang chỉnh sửa / cài đặt. Từ `lg` dính (`sticky`), thân cuộn, chân là
  `InspectorBar` chứa nút `brand` của trang; dưới `lg` card nằm trong luồng và thanh hành động là thanh
  kính dính đáy (trên thanh tab).
- **Lưới**: trang dùng hết bề ngang, không bó `max-w-3xl`. Mẫu: `lg:grid-cols-[minmax(0,1fr)_20rem]`,
  `xl:` thêm 1 cột nội dung (2 cột panel + inspector), `2xl:` nới inspector `22rem`. Màn rộng không để
  khoảng trống lớn; màn 390 luôn 1 cột.
- **Loading**: `PanelSkeleton` (dải tiêu đề + thân) theo đúng lưới của trang.
- **Trang danh sách lớn (Thư viện)**: 1 **khung phẳng** cao hết màn hình (`md:flex-1`, 1 lớp `rounded-2xl
bg-card ring-1`, `overflow-clip` để `sticky` vẫn chạy), không lồng card trong card. Bên trong: bộ lọc
  (md / lg: dải trên có `border-b`; xl+: cột trái `w-72` có `border-r`, nội dung dính dưới topbar) + cột kết
  quả (dải công cụ `min-h-16 border-b`, cao bằng dải "Bộ lọc" để 2 đường kẻ thẳng hàng). Ô lô là ô phẳng
  (`p-2`, nền `muted` khi rê chuột), không viền. Điện thoại: không có khung; ô tìm + nút "Lọc" (các bộ lọc
  còn lại trong sheet đáy) + chip trạng thái cuộn ngang.
- **Trang chi tiết cao đúng 1 màn hình (Lô ảnh `/library/[id]`)**: từ `lg` gốc trang có chiều cao xác định
  `lg:h-[calc(100dvh-var(--app-topbar-offset)-2.5rem)] lg:-mb-6 lg:min-h-[36rem]` (topbar 4rem + `pt` của main
  ở trên, chừa 1.5rem dưới), lưới `lg:flex-1 lg:min-h-0 lg:grid-rows-[minmax(0,1fr)]` (không `items-start`):
  panel ảnh `lg:flex-1 lg:min-h-0`, thân panel `lg:overflow-y-auto` (dải tiêu đề đứng yên, ảnh nhiều thì cuộn
  trong khung); inspector kéo hết chiều cao (thân cuộn, `InspectorBar` ở đáy), không cần `sticky`. Lưới ảnh
  `repeat(auto-fit,minmax(min,cap))`: ít ảnh thì ô to dần tới `cap`, nhiều ảnh xếp đủ cột. Dưới `lg` trang
  chạy theo luồng bình thường; cửa sổ thấp hơn `min-h` thì cả trang cuộn.

## Khung ứng dụng

### Desktop / tablet (>= 768px)

- `SidebarProvider` `--sidebar-width: 16.5rem`, `<Sidebar variant="floating" collapsible="icon">`;
  tablet tự thu gọn.
- Header sidebar: `BrandLogo height=30` (thu gọn: `BrandMark size=32`).
- Nhóm nav: chính, "Thư viện & Kho", "Quản trị" (chỉ admin).
- Mục active: `data-[active=true]:bg-brand-red/10 data-[active=true]:font-semibold data-[active=true]:text-brand-ink`.
- Footer sidebar: `SidebarVersion` → menu người dùng → link pháp lý.
- Topbar dính: `glass rounded-2xl h-14` gồm SidebarTrigger, breadcrumb, ThemeToggle.

### Điện thoại (< 768px) - ưu tiên số 1

- Không sidebar. **Thanh tab dưới cố định** `glass-strong fixed inset-x-0 bottom-0 z-40 md:hidden`:
  4 tab + "Menu". Tab `h-15 text-[11px]`, tab active có pill `h-8 w-14 rounded-full bg-brand-red/12`.
- "Menu" mở bottom `Sheet` `rounded-t-3xl max-h-[85dvh]`: avatar, link quản trị, cập nhật, giao diện,
  đăng xuất.
- Thanh tab ẩn khi bàn phím mở (`html[data-kb-open]`). Dùng `--app-bottom-offset` cho toast và thanh
  hành động dính đáy.
- Topbar phẳng (không bo, viền dưới mảnh). Card cấp cao nhất tràn viền.

## Lightbox / xem ảnh phóng to (dự án tự làm, bộ vendored không có)

- Bấm vào **bất kỳ** ảnh nào (ảnh tải lên, ảnh nhân vật, logo, ảnh kết quả) → mở viewer toàn màn hình.
- Thư viện đề xuất: `yet-another-react-lightbox` + plugin `Zoom`, `Counter`, `Download` (MIT). Kiểm
  `minimumReleaseAge` trước khi cài. Style lại theo token (nền scrim `oklch(0.2 0.02 30/0.92)`, nút
  pill glass).
- Bắt buộc trên mobile: pinch-zoom, double-tap zoom, kéo để di chuyển khi đang zoom, vuốt ngang chuyển
  ảnh, vuốt xuống để đóng, nút đóng to ở góc trên (chừa safe-area).
- Desktop: phím ← → Esc, cuộn chuột để zoom.
- Ảnh kết quả trong viewer có thanh hành động: Tải về, Chèn logo, Tạo lại, Xóa.
- Luôn nạp ảnh gốc độ phân giải đầy đủ trong viewer; lưới thumbnail dùng ảnh thu nhỏ (webp 512px).

## Chữ trong UI (tiếng Việt)

- Mọi chuỗi UI nằm ở `src/lib/i18n/vi/<feature>.ts` (`export const x = {...} as const`), chuỗi động là hàm.
- Xưng "bạn", ngắn, động từ đứng đầu ("Tạo 8 ảnh", "Tải tất cả").
- Chính tả theo noti.vn design system: "Huỷ", "Xoá".
- **Cấm em dash (—, U+2014)** ở mọi chuỗi trong `src/` và `docs/*.md` (có test `no-em-dash.test.ts`).
  Dùng " - ". En dash "–" được phép.
- Lỗi: nói chuyện gì xảy ra + làm gì tiếp ("Tài khoản ChatGPT hết hạn mức đến 14:30. Ảnh còn lại sẽ
  chạy bằng tài khoản khác.").
- Dấu "…" cho trạng thái đang tải.

## Tài liệu hướng dẫn người dùng (`docs/huong-dan-*.md`)

Theo mẫu: `# Tiêu đề` → `> **Dành cho:** …` `> **Bạn nhận được:** …` → `## Cần chuẩn bị` →
`## Làm từng bước` (luôn ghi cả đường đi trên điện thoại: **Menu** → **X**) → `## Bạn sẽ thấy` →
`## Lỗi hay gặp` (tiêu đề = nguyên văn thông báo lỗi trên UI) → `## An toàn` → `## Bài liên quan`.
