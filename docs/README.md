# Tài liệu Gen Image by noti.vn

Gen Image là web tự host tạo ảnh feedback, ảnh UGC cho sản phẩm bằng tài khoản web ChatGPT và Gemini.

| Bài                               | Dành cho                      | Nội dung                                                                                        |
| --------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------- |
| [Cài đặt](cai-dat.md)             | Người cài máy chủ             | Chuẩn bị VPS, tên miền, cài bằng một dòng lệnh, tạo quản trị viên đầu tiên, xử lý lỗi khi cài.  |
| [Sử dụng](su-dung.md)             | Nhân viên tạo ảnh             | Tạo ảnh feedback, ghép UGC, bút tô đồ vật, Thư viện, tải ảnh, chèn logo, mẹo trên điện thoại.   |
| [Tài khoản AI](tai-khoan-ai.md)   | Quản trị viên                 | Thêm tài khoản ChatGPT và Gemini, đọc trạng thái, an toàn tài khoản, giới hạn về dấu AI.        |
| [Cập nhật](cap-nhat.md)           | Quản trị viên, người vận hành | Kiểm tra bản mới, cập nhật một chạm, quay về bản cũ, cập nhật bằng tay, ghi chú từng phiên bản. |
| [Sao lưu & khôi phục](sao-luu.md) | Người vận hành                | Sao lưu tự động, sao lưu ngay, chép ra ngoài máy chủ, khôi phục trên máy cũ hoặc máy mới.       |

Lệnh trên máy chủ đều dạng `sudo gen-image ...`. Thư mục cài đặt mặc định: `/opt/gen-image`.

> **Lưu ý:** Không gửi file `.env`, token ChatGPT, cookie Gemini hay mật khẩu vào chat, email hoặc ảnh chụp màn hình, kể cả khi nhờ người khác hỗ trợ.
