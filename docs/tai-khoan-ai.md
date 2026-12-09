# Tài khoản AI (ChatGPT và Gemini)

> **Dành cho:** Quản trị viên.
> **Bạn nhận được:** Gen Image tạo ảnh bằng tài khoản web ChatGPT và Gemini của công ty, biết đọc trạng thái tài khoản và giữ tài khoản an toàn.

Trang quản lý: **Quản trị** → **Tài khoản AI** (`/settings/ai-accounts`). Chỉ quản trị viên thấy trang này.

## Cách hệ thống dùng tài khoản

- Hai dịch vụ riêng gọi là **gateway** đăng nhập vào ChatGPT và Gemini thay bạn: `chatgpt-gateway` và `gemini-gateway`.
- Token ChatGPT và cookie Gemini **chỉ nằm trong gateway**. Ứng dụng chỉ giữ mã tham chiếu, không lưu, không hiện lại, không ghi vào nhật ký.
- Mỗi ảnh là một lượt gọi riêng, trong một cuộc trò chuyện tạm thời hoặc được ẩn/xoá sau khi xong, để lịch sử chat của tài khoản không bị đầy.
- Lô 20 ảnh được chia cho các tài khoản đang **Hoạt động**. Càng nhiều tài khoản, lô càng xong nhanh.
- Tài khoản hết lượt thì hệ thống tự chuyển ảnh sang tài khoản khác. Hết sạch tài khoản thì ảnh hiện "Đang chờ tài khoản AI".

## Trước khi thêm tài khoản

- Dùng **tài khoản riêng cho việc tạo ảnh**, không dùng tài khoản cá nhân hay tài khoản chứa dữ liệu quan trọng của công ty.
- Gen Image dùng giao diện web của ChatGPT và Gemini theo cách **không chính thức**. Việc này có thể trái điều khoản của OpenAI và Google; tài khoản có thể bị giới hạn, yêu cầu đăng nhập lại hoặc bị khoá. Hãy chấp nhận rủi ro này trước khi dùng.
- Khi thêm tài khoản, trang hiện hộp rủi ro: đọc kỹ và tích xác nhận mới thêm được. Thao tác thêm cũng hỏi lại mật khẩu (và mã 2 bước nếu bật).
- Tắt **Memory** (ChatGPT) và **Hoạt động trong Ứng dụng Gemini** (Google) của tài khoản để ảnh và mô tả không bị lưu lại.
- Không dán token, cookie, đường dẫn callback vào chat, email hoặc ảnh chụp màn hình. Chỉ dán vào ô trên trang **Tài khoản AI**.

## ChatGPT

Gateway ChatGPT giữ một **nhóm tài khoản** (pool) và tự chọn tài khoản cho mỗi ảnh. Thêm bao nhiêu tài khoản tuỳ bạn.

### Cách 1: Đăng nhập OpenAI (khuyên dùng, tự gia hạn)

1. Bấm **Thêm tài khoản AI** → chọn ChatGPT → **Đăng nhập OpenAI**.
2. Bấm link đăng nhập, trang OpenAI mở trong tab mới. Đăng nhập bằng tài khoản dành cho tạo ảnh.
3. Đăng nhập xong, trình duyệt chuyển tới một địa chỉ bắt đầu bằng `https://platform.openai.com/auth/callback?...` (trang có thể trắng hoặc báo lỗi, không sao).
4. Chép **nguyên địa chỉ** trên thanh địa chỉ, dán vào ô trên Gen Image, bấm xác nhận.
5. Thẻ tài khoản hiện **Tự gia hạn**, gói và hạn mức ảnh.

### Cách 2: Dán access token (không tự gia hạn)

1. Đăng nhập `chatgpt.com` bằng tài khoản dành cho tạo ảnh.
2. Mở `https://chatgpt.com/api/auth/session` trong cùng trình duyệt, chép giá trị `accessToken`.
3. Bấm **Thêm tài khoản AI** → ChatGPT → **Dán access token**, dán vào, xác nhận.
4. Thẻ hiện **Hết hạn dd/MM**. Tới ngày đó phải dán token mới. Vì vậy nên dùng Cách 1.

### Lưu ý với ChatGPT

- Mỗi ảnh tạo trong một cuộc trò chuyện mới. Công tắc **Ảnh không lưu lịch sử ChatGPT** (bật sẵn) làm gateway ẩn cuộc trò chuyện sau khi ảnh tạo xong. Lượt tạo bị lỗi có thể vẫn còn trong lịch sử.
- Hạn mức ảnh tuỳ gói (Free, Plus, Pro) và do OpenAI quyết định. Mỗi tài khoản chỉ tạo được vài ảnh cùng lúc; một ảnh mất khoảng 1-2 phút.
- Tài khoản tự gia hạn có nút **Gia hạn ngay** khi phiên sắp hết.
- OpenAI đổi cơ chế chống bot thì gateway có thể lỗi tới khi có bản vá; cập nhật Gen Image khi có bản mới.

## Gemini

Mỗi container `gemini-gateway` giữ **đúng 1 tài khoản Google**. Trang hiện một thẻ cho mỗi container (mặc định có `gemini-1`).

### Dán cookie bằng tay

Nên dùng **Firefox**: Chrome và Edge có cơ chế làm cookie hết hạn sau vài giờ.

1. Mở Firefox, đăng nhập `https://gemini.google.com` bằng tài khoản dành cho tạo ảnh. Thử tạo một ảnh để chắc tài khoản dùng được.
2. Nhấn **F12** → tab **Lưu trữ** (Storage) → **Cookie** → `https://gemini.google.com`.
3. Tìm hai dòng `__Secure-1PSID` và `__Secure-1PSIDTS`, chép **giá trị** của từng dòng.
4. Trên Gen Image, ở thẻ Gemini, dán hai giá trị vào hai ô tương ứng, bấm lưu. Thẻ có nút **Mở Gemini** và hướng dẫn F12 ngay trên trang.
5. Bấm **Kết nối lại** nếu thẻ chưa chuyển sang **Hoạt động**.
6. Đóng tab Gemini mà **không đăng xuất** (đăng xuất làm cookie vừa chép hết hiệu lực).

### Tự đồng bộ cookie bằng tiện ích "Noti Gemini Sync"

Dùng khi Gen Image đã chạy trên tên miền HTTPS công khai (cài theo [Cài đặt](cai-dat.md)).

1. Trên thẻ Gemini, trang hiện **token tiện ích** và hướng dẫn cài tiện ích trình duyệt "Noti Gemini Sync".
2. Cài tiện ích trên trình duyệt đang đăng nhập Gemini, dán địa chỉ Gen Image và token tiện ích.
3. Tiện ích tự gửi cookie mới về gateway mỗi khi Google đổi cookie. Gateway tự kết nối lại, không cần khởi động lại.

Tiện ích chỉ gửi tới đường dẫn `/api/extension/...` của tên miền, qua HTTPS. Trang quản trị gateway không mở ra Internet. Token tiện ích là bí mật như cookie: không chia sẻ.

### Thêm tài khoản Gemini thứ hai trở lên

Mỗi tài khoản cần thêm một container. Đây là việc trên máy chủ, nên nhờ noti.vn hỗ trợ lần đầu.

1. `sudo gen-image config`, sửa `GEMINI_GATEWAYS` thêm instance mới, cách nhau dấu phẩy:

```
GEMINI_GATEWAYS=gemini-1=http://gemini-gateway:22222,gemini-2=http://gemini-gateway-2:22222
```

2. Thêm service `gemini-gateway-2` cùng image với `gemini-gateway`, **volume dữ liệu riêng**, không map cổng host trùng với `gemini-gateway`. Ví dụ file `/opt/gen-image/docker-compose.override.yml`:

```yaml
services:
  gemini-gateway-2:
    extends:
      file: docker-compose.yml
      service: gemini-gateway
    ports: !reset []
    volumes: !override
      - gemini_gateway_2_data:/app/data
volumes:
  gemini_gateway_2_data:
```

3. Khởi động: `cd /opt/gen-image && sudo docker compose up -d`.
4. Trang **Tài khoản AI** hiện thêm thẻ `gemini-2`. Dán cookie của tài khoản Google thứ hai như trên.

Mỗi container dùng thêm khoảng 512 MB RAM.

## Trạng thái trên thẻ tài khoản

| Trạng thái            | Ý nghĩa                                              | Việc cần làm                                                                |
| --------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------- |
| **Hoạt động**         | Đang dùng được để tạo ảnh.                           | Không cần làm gì.                                                           |
| **Hết lượt**          | Đã hết hạn mức tạm thời. Thẻ ghi giờ dùng lại được.  | Chờ. Ảnh tự chuyển sang tài khoản khác.                                     |
| **Cần đăng nhập lại** | Token hoặc cookie hết hạn, bị đăng xuất.             | ChatGPT: thêm lại bằng Cách 1. Gemini: dán cookie mới hoặc dùng tiện ích.   |
| **Bị chặn**           | Nhà cung cấp tạm chặn tài khoản (nghi bot, vi phạm). | Tạm tắt tài khoản vài giờ đến vài ngày. Bị lặp lại thì thay tài khoản khác. |
| **Đã tắt**            | Quản trị viên tắt bằng công tắc trên thẻ.            | Bật lại khi muốn dùng.                                                      |

Thẻ báo **Dịch vụ chưa chạy**: gateway chưa bật hoặc đang khởi động. Kiểm tra `sudo gen-image status`, bật bằng `sudo gen-image gateway enable chatgpt` (hoặc `gemini`), xem lỗi bằng `sudo gen-image logs chatgpt-gateway`. Bấm **Thử lại** trên trang.

Trang **Tổng quan** cũng hiện số tài khoản AI đang hoạt động để bạn thấy sớm khi có sự cố.

## Ảnh tạo ra và dấu vết AI

Sau khi AI tạo ảnh, Gen Image tự:

- gỡ **watermark nhìn thấy** của Gemini (ngôi sao ở góc ảnh),
- xoá metadata AI trong file (C2PA / Content Credentials, EXIF, XMP, IPTC),
- ghi EXIF mới giống ảnh chụp bằng điện thoại, xuất lại file `.jpg` chất lượng cao.

Gen Image **không gỡ** watermark vô hình nằm trong điểm ảnh (SynthID của Google, dấu tương tự của OpenAI) và không cố gỡ. Công cụ phát hiện ảnh AI vẫn có thể nhận ra ảnh. Không quảng cáo với khách rằng ảnh "không còn dấu AI". Dùng ảnh theo đúng quy định quảng cáo và pháp luật về nội dung do AI tạo.
