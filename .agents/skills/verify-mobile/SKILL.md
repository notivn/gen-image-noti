---
name: verify-mobile
description: Verify a UI change actually works on phone and desktop - open the page at 390x844 and 1440x900, light and dark, exercise the main flow, check touch targets, sticky bars, lightbox, and capture screenshots. Use after any UI change and before reporting UI work as done.
---

# verify-mobile

## Cách chạy

1. Đảm bảo app đang chạy (`pnpm dev` + `pnpm worker:dev` với `GATEWAY_FAKE=1` nếu luồng cần tạo ảnh) và có user test
   (seed e2e).
2. Dùng MCP `chrome-devtools` (hoặc Playwright):
   - `resize_page` 390x844 → `navigate_page` tới trang → `take_screenshot`.
   - Thao tác luồng chính bằng `click`/`fill`/`upload_file` (ví dụ: tải ảnh, chọn prompt, đặt số lượng 4,
     bấm Tạo, chờ ô đầu tiên xong, mở lightbox, đóng).
   - Lặp lại ở 1440x900. Bật dark mode (toggle hoặc `emulate` prefers-color-scheme) chụp thêm 1 ảnh mỗi cỡ.
   - `list_console_messages`: không có error/warning mới.
3. Kiểm danh sách:
   - [ ] Không cuộn ngang ở 390px; chữ không tràn; ảnh giữ tỉ lệ.
   - [ ] Nút/ô chọn >= 40px; nút chính nhìn thấy mà không phải cuộn (sticky) và không bị thanh tab/bàn phím che.
   - [ ] Có đủ loading / empty / error state.
   - [ ] Bấm mọi ảnh đều phóng to; lightbox zoom, vuốt, đóng được.
   - [ ] Đúng 1 nút brand; màu, bo góc, glass theo noti.
   - [ ] Tab bàn phím đi đúng thứ tự, focus ring thấy rõ.
4. Báo cáo: liệt kê ảnh chụp (đường dẫn đầy đủ), các mục đạt/không đạt, lỗi console. Không nói "đã kiểm"
   nếu chưa thật sự mở trang.

Có bộ Playwright thì chạy thêm `pnpm test:e2e --project=smoke-390 --project=smoke-1440`.
