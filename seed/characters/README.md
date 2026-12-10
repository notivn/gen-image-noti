# Nhân vật mẫu có sẵn

6 nhân vật mẫu cài sẵn vào Kho → Nhân vật khi ứng dụng chạy lần đầu (`src/server/seed/characters-seed.ts`).

- Nguồn: ảnh do chủ dự án tạo bằng AI cho dự án này (2026-12-10), không phải ảnh người thật / ảnh khách.
- Mỗi file là bảng nhiều góc chụp của 1 nhân vật (áo thun trắng, nền trơn) để AI giữ đúng khuôn mặt và dáng người.
- Đã xuất lại JPG (chất lượng 90), không có EXIF / XMP / ICC.
- Danh sách tên, nhãn và file: `src/server/seed/characters.ts`. Đổi ảnh ở đây chỉ ảnh hưởng bản cài mới; bản đã cài
  không bị thêm lại nhân vật đã xoá.
