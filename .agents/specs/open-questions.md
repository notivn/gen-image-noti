# Câu hỏi còn mở (cần chủ dự án chốt)

> Agent: không tự quyết các mục dưới. Nếu một việc phụ thuộc vào mục chưa chốt, dùng giá trị "Tạm dùng"
> và để cấu hình được (env/setting), rồi nhắc chủ dự án.

| #   | Câu hỏi                                                                                                                        | Tạm dùng                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| 1   | Tên sản phẩm hiển thị (vd "Feedback Studio by noti.vn")?                                                                       | "Gen Image by noti.vn"                                                          |
| 2   | ~~Repo GitHub & tên image~~ **Chốt 2026-12-10:** repo `notivn/gen-image-noti` (mở public khi deploy), image `ghcr.io/notivn/gen-image-noti` | Đã chốt; `UPDATE_REPO` mặc định repo này |
| 3   | Staff có xem được ảnh của cả đội không?                                                                                        | Có (cài đặt bật/tắt)                                                            |
| 4   | Staff có được thêm Nhân vật / Logo không?                                                                                      | Nhân vật: có; Logo: không                                                       |
| 5   | Thời gian giữ ảnh?                                                                                                             | Giữ mãi, admin đặt tự xóa sau N ngày                                            |
| 6   | Nhà cung cấp mặc định khi "Tự động"?                                                                                           | Luân phiên theo sức khỏe tài khoản                                              |
| 7   | Có cần chạy trên ARM (VPS ARM) không?                                                                                          | Build multi-arch                                                                |
| 8   | Thiết bị dùng cho EXIF ngẫu nhiên?                                                                                             | Chỉ điện thoại, lấy từ `PHONE_DEVICES` (`camera-profiles.ts`), admin bật/tắt từng máy |
| 9   | Có ghi GPS giả vào EXIF không?                                                                                                 | Không                                                                           |
| 10  | Chạy gateway riêng cho app này hay dùng chung gateway của ứng dụng khác đang chạy?                                             | Riêng (stack riêng, cổng host 33343/22242 để không đụng gateway khác nếu chung VPS) |
| 11  | Cần mấy tài khoản Gemini? (1 container = 1 tài khoản)                                                                          | 1 (`gemini-1`), thêm bằng env `GEMINI_GATEWAYS` + service compose               |
| 12  | Cookie Gemini vào gateway bằng extension "Noti Gemini Sync" (cần domain HTTPS công khai) hay dán tay trong trang Tài khoản AI? | Dán tay trước; extension làm sau khi có domain                                  |
