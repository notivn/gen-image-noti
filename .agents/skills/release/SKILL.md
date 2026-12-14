---
name: release
description: Prepare a new version release of this app - bump version, write release-notes/vX.Y.Z.md in the plain-text noti format, update docs/cap-nhat.md, check migrations and env changes, and (only when the owner asks) tag and push. Use when the owner asks to release, publish, or bump a version.
---

# release

Đọc `.agents/references/update-system.md` mục "Phát hành".

## Các bước

1. Xác định số phiên bản (semver): sửa lỗi → patch; tính năng → minor. Hỏi chủ dự án nếu không rõ.
2. Cập nhật `package.json` `version` (không có "v").
3. Viết `release-notes/vX.Y.Z.md` (text thuần, không markdown đậm/link; dòng 1 là
   `<Tên sản phẩm> by noti.vn - phiên bản X.Y.Z`, dòng 2 là 1 câu tóm tắt; các mục `TÍNH NĂNG`, `THAY ĐỔI`,
   `SỬA LỖI`, `CÁCH CẬP NHẬT`). 3 dòng đầu hiện trên thẻ cập nhật nên phải tự giải thích được.
   Không em dash.
4. `CÁCH CẬP NHẬT` luôn nêu: bấm Cập nhật ngay; có cần thêm biến `.env` không (liệt kê); có migration
   không; quay về bản cũ có an toàn không; image nào thay đổi (app/updater/gateway).
5. Thêm mục `## Lên bản X.Y.Z (ngày)` vào `docs/cap-nhat.md`.
6. Kiểm: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`, schema drift = 0, gateway test xanh.
7. **Dừng và hỏi** chủ dự án trước khi `git tag vX.Y.Z` và `git push --tags` (tag kích hoạt build + ký
   cosign + GitHub Release).
