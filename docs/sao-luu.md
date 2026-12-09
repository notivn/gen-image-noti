# Sao lưu & khôi phục

> **Dành cho:** Người vận hành máy chủ.
> **Bạn nhận được:** Biết hệ thống tự sao lưu gì, sao lưu ngay khi cần, chép ra ngoài máy chủ và khôi phục trên máy cũ hoặc máy mới.

Mọi lệnh chạy trên VPS bằng `sudo gen-image ...`. Bản sao lưu nằm ở `/opt/gen-image/backups/`.

## Hệ thống tự sao lưu gì

| File                              | Khi nào                     | Chứa gì                                                                                                | Giữ bao lâu                          |
| --------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| `genimage_YYYY-MM-DD_HHMMSS.dump` | Mỗi ngày (dịch vụ `backup`) | Toàn bộ cơ sở dữ liệu (người dùng, lô ảnh, prompt mẫu, logo, nhân vật, cài đặt), dạng `pg_dump` custom | `BACKUP_KEEP_DAYS` ngày, mặc định 14 |
| `media_YYYY-MM-DD_HHMMSS.tar.gz`  | Mỗi ngày, cùng lúc          | Thư mục ảnh: ảnh tải lên, ảnh đã tạo, logo, nhân vật                                                   | Như trên                             |
| `pre-update-YYYYMMDD-HHMMSS.dump` | Trước mỗi lần cập nhật      | Chỉ cơ sở dữ liệu                                                                                      | 3 bản gần nhất                       |

- Ảnh chiếm nhiều chỗ. Không muốn sao lưu ảnh hằng ngày: đặt `BACKUP_MEDIA=0` bằng `sudo gen-image config`. Khi đó tự lo sao lưu ảnh theo cách khác.
- Đổi số ngày giữ: sửa `BACKUP_KEEP_DAYS` cũng bằng `sudo gen-image config`.
- Theo dõi dung lượng: `df -h /` và `sudo du -sh /opt/gen-image/backups`.

## Hệ thống KHÔNG sao lưu gì

- **Tài khoản trong gateway**: token ChatGPT, cookie Gemini nằm trong volume riêng của `chatgpt-gateway`, `gemini-gateway`. Đây là bí mật nên cố ý không đưa vào bản sao lưu. Khôi phục sang máy mới thì phải thêm lại tài khoản AI.
- **File `.env`**: chứa khoá đăng nhập và mật khẩu cơ sở dữ liệu. Tự chép `.env` ra nơi an toàn (trình quản lý mật khẩu, ổ mã hoá), không để chung thư mục với bản sao lưu gửi đi.
- **Ảnh đã xoá quá 7 ngày**: ảnh và lô bị xoá được dọn khỏi ổ đĩa sau 7 ngày. Cài đặt **Tự xoá ảnh đã tạo** ở **Quản trị** → **Xử lý ảnh** (mặc định giữ mãi) cũng làm ảnh cũ biến mất khỏi các bản sao lưu sau.

## Sao lưu ngay

Nên chạy trước khi sửa `.env`, chuyển máy hoặc làm việc lớn:

```bash
sudo gen-image backup
sudo gen-image backups      # liệt kê, mới nhất trước
```

## Chép bản sao lưu ra ngoài máy chủ

Bản sao lưu nằm cùng máy với dữ liệu: VPS hỏng là mất cả hai. Chép ra nơi khác mỗi ngày.

Kéo về một máy khác bằng `rsync` (chạy trên máy nhận, cần SSH vào VPS):

```bash
rsync -av root@anh.congty.vn:/opt/gen-image/backups/ ~/gen-image-backups/
```

Hoặc đẩy lên lưu trữ đám mây bằng `rclone` (đã cấu hình remote tên `kho`), chạy trên VPS:

```bash
sudo rclone copy /opt/gen-image/backups kho:gen-image-backups --max-age 48h
```

Đặt lịch hằng ngày bằng cron của root (`sudo crontab -e`):

```
30 3 * * * rclone copy /opt/gen-image/backups kho:gen-image-backups --max-age 48h
```

Nơi lưu bên ngoài nên giới hạn người đọc: bản sao lưu chứa ảnh của khách và dữ liệu người dùng.

## Khôi phục trên cùng máy

1. Xem danh sách, chọn bản muốn quay về:

```bash
sudo gen-image backups
```

2. Khôi phục cơ sở dữ liệu, kèm ảnh nếu cần:

```bash
sudo gen-image restore /opt/gen-image/backups/genimage_2026-12-08_031500.dump /opt/gen-image/backups/media_2026-12-08_031500.tar.gz
```

3. Gõ `KHOI PHUC` khi được hỏi để xác nhận.
4. Lệnh tự dừng `web` và `worker`, khôi phục, rồi chạy lại. Trong vài phút đó không ai dùng được web.
5. Kiểm tra: `sudo gen-image status`, đăng nhập, mở **Thư viện** xem ảnh còn đủ.

Lưu ý:

- Dữ liệu tạo sau thời điểm sao lưu sẽ mất. Muốn giữ thì chạy `sudo gen-image backup` trước, để còn đường quay lại.
- Chỉ đưa file `.dump`: chỉ cơ sở dữ liệu được khôi phục, thư mục ảnh giữ nguyên. Ảnh tạo sau thời điểm sao lưu vẫn nằm trên đĩa nhưng không hiện trong Thư viện.
- Tài khoản AI trong gateway không bị đụng tới.

## Khôi phục sang máy mới

1. Cài Gen Image trên máy mới theo [Cài đặt](cai-dat.md), **cùng phiên bản** với máy cũ (`--version X.Y.Z`; xem bản máy cũ trong tên file hoặc `sudo gen-image version`). Không cần tạo quản trị viên ở `/setup`.
2. Chép bản sao lưu sang máy mới:

```bash
sudo mkdir -p /opt/gen-image/backups
sudo rsync -av root@<ip-may-cu>:/opt/gen-image/backups/genimage_2026-12-08_031500.dump /opt/gen-image/backups/
sudo rsync -av root@<ip-may-cu>:/opt/gen-image/backups/media_2026-12-08_031500.tar.gz /opt/gen-image/backups/
```

3. Khôi phục như mục trên (gõ `KHOI PHUC`).
4. Đăng nhập bằng tài khoản của máy cũ.
5. Vào **Quản trị** → **Tài khoản AI**: thêm lại từng tài khoản ChatGPT, dán lại cookie cho từng thẻ Gemini (xem [Tài khoản AI](tai-khoan-ai.md)). Thẻ ChatGPT cũ không còn trong gateway thì xoá đi.
6. Đổi DNS của tên miền sang IP máy mới nếu chuyển hẳn. Tắt máy cũ để tránh hai máy cùng dùng một tài khoản AI.

## Tập khôi phục thử

Bản sao lưu chưa từng khôi phục thử thì chưa chắc dùng được. Mỗi quý một lần:

1. Thuê một VPS tạm, cài cùng phiên bản (có thể `--gateways gemini` để đỡ RAM, không cần thêm tài khoản AI).
2. Khôi phục bản sao lưu mới nhất từ nơi lưu bên ngoài (không lấy từ máy đang chạy).
3. Đăng nhập, mở vài lô ảnh, tải 1 ảnh. Ghi lại thời gian khôi phục.
4. Xoá VPS tạm.

## Lệnh liên quan

| Lệnh                                                | Việc                                                                                |
| --------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `sudo gen-image backup`                             | Sao lưu ngay (cơ sở dữ liệu + ảnh nếu `BACKUP_MEDIA` bật)                           |
| `sudo gen-image backups`                            | Liệt kê bản sao lưu                                                                 |
| `sudo gen-image restore <file.dump> [media.tar.gz]` | Khôi phục, hỏi gõ `KHOI PHUC`                                                       |
| `sudo gen-image logs db`                            | Nhật ký cơ sở dữ liệu                                                               |
| `sudo gen-image unlock <email>`                     | Mở khoá đăng nhập cho người nhập sai nhiều lần                                      |
| `sudo gen-image reset-password <email>`             | In mật khẩu tạm, người dùng phải đổi ở lần đăng nhập sau, mọi phiên cũ bị đăng xuất |
