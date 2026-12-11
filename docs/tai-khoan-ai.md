# Tài khoản AI (ChatGPT và Gemini)

> **Dành cho:** Quản trị viên.
> **Bạn nhận được:** Gen Image tạo ảnh bằng tài khoản web ChatGPT và Gemini của công ty, biết đọc trạng thái tài khoản và giữ tài khoản an toàn.

Trang quản lý: **Quản trị** → **Tài khoản AI** (`/settings/ai-accounts`). Chỉ quản trị viên thấy trang này.

## Cách hệ thống dùng tài khoản

- Hai dịch vụ riêng gọi là **gateway** đăng nhập vào ChatGPT và Gemini thay bạn: `chatgpt-gateway` và `gemini-gateway`.
- Token ChatGPT và cookie Gemini **chỉ nằm trong gateway**. Ứng dụng chỉ giữ mã tham chiếu, không lưu, không hiện lại, không ghi vào nhật ký.
- Mỗi ảnh là một lượt gọi riêng, trong một cuộc trò chuyện tạm thời hoặc được ẩn/xoá sau khi xong, để lịch sử chat của tài khoản không bị đầy.
- Lô 20 ảnh được chia cho các tài khoản đang **Hoạt động**. Càng nhiều tài khoản, lô càng xong nhanh.
- Tài khoản hết lượt hoặc lỗi thì hệ thống tự chuyển ảnh sang kết nối khác đang sẵn sàng. Hết sạch kết nối thì ảnh hiện "Đang chờ tài khoản AI". Vì vậy nên thêm vài kết nối.
- Trang chưa hiện gì cho tới khi bạn bấm **Thêm kết nối** và thêm tài khoản ChatGPT hoặc Gemini đầu tiên.
- **ChatGPT** và **Gemini** luôn có sẵn để chọn trong **Thêm kết nối**. Nếu gateway của loại đó chưa chạy trên máy chủ, ô chọn và hộp thêm tài khoản hiện cảnh báo màu cam kèm lệnh bật (`sudo gen-image gateway enable gemini` hoặc `chatgpt`); lưu sẽ báo lỗi cho tới khi gateway chạy. Bộ cài mặc định bật cả hai gateway.

## Trước khi thêm tài khoản

- Dùng **tài khoản riêng cho việc tạo ảnh**, không dùng tài khoản cá nhân hay tài khoản chứa dữ liệu quan trọng của công ty.
- Gen Image dùng giao diện web của ChatGPT và Gemini theo cách **không chính thức**. Việc này có thể trái điều khoản của OpenAI và Google; tài khoản có thể bị giới hạn, yêu cầu đăng nhập lại hoặc bị khoá. Hãy chấp nhận rủi ro này trước khi dùng.
- Khi thêm tài khoản, trang hiện hộp rủi ro: đọc kỹ và tích xác nhận mới thêm được. Thao tác thêm cũng hỏi lại mật khẩu (và mã 2 bước nếu bật).
- Tắt **Memory** (ChatGPT) và **Hoạt động trong Ứng dụng Gemini** (Google) của tài khoản để ảnh và mô tả không bị lưu lại.
- Không dán token, cookie, đường dẫn callback vào chat, email hoặc ảnh chụp màn hình. Chỉ dán vào ô trên trang **Tài khoản AI**.

## ChatGPT

Gateway ChatGPT giữ một **nhóm tài khoản** (pool) và tự chọn tài khoản cho mỗi ảnh. Thêm bao nhiêu tài khoản tuỳ bạn.

### Cách 1: Đăng nhập OpenAI (khuyên dùng, tự gia hạn)

1. Bấm **Thêm kết nối** → chọn **ChatGPT** → **Đăng nhập OpenAI**.
2. Bấm link đăng nhập, trang OpenAI mở trong tab mới. Đăng nhập bằng tài khoản dành cho tạo ảnh.
3. Đăng nhập xong, trình duyệt chuyển tới một địa chỉ bắt đầu bằng `https://platform.openai.com/auth/callback?...` (trang có thể trắng hoặc báo lỗi, không sao).
4. Chép **nguyên địa chỉ** trên thanh địa chỉ, dán vào ô trên Gen Image, bấm xác nhận.
5. Thẻ tài khoản hiện **Tự gia hạn**, gói và hạn mức ảnh.

### Cách 2: Dán access token (không tự gia hạn)

1. Đăng nhập `chatgpt.com` bằng tài khoản dành cho tạo ảnh.
2. Mở `https://chatgpt.com/api/auth/session` trong cùng trình duyệt, chép giá trị `accessToken`.
3. Bấm **Thêm kết nối** → **ChatGPT** → **Dán access token**, dán vào, xác nhận.
4. Thẻ hiện **Hết hạn dd/MM**. Tới ngày đó phải dán token mới. Vì vậy nên dùng Cách 1.

### Lưu ý với ChatGPT

- Mỗi ảnh tạo trong một cuộc trò chuyện mới. Công tắc **Ảnh không lưu lịch sử ChatGPT** (bật sẵn) làm gateway ẩn cuộc trò chuyện sau khi ảnh tạo xong. Lượt tạo bị lỗi có thể vẫn còn trong lịch sử.
- Hạn mức ảnh tuỳ gói (Free, Plus, Pro) và do OpenAI quyết định. Mỗi tài khoản chỉ tạo được vài ảnh cùng lúc; một ảnh mất khoảng 1-2 phút.
- Tài khoản tự gia hạn có nút **Gia hạn ngay** khi phiên sắp hết.
- OpenAI đổi cơ chế chống bot thì gateway có thể lỗi tới khi có bản vá; cập nhật Gen Image khi có bản mới.

## Gemini

Một gateway `gemini-gateway` giữ **nhiều tài khoản Google**. Mỗi tài khoản thêm bằng cách dán cookie, giống dán token ChatGPT. Mỗi tài khoản là một thẻ trên trang.

### Thêm tài khoản Gemini

Nên dùng **Firefox**: Chrome và Edge có cơ chế làm cookie hết hạn sau vài giờ.

Từ khoảng 19/11/2026 Google không còn nhận riêng hai cookie `__Secure-1PSID` và `__Secure-1PSIDTS`: phải dán **cả dòng Cookie** của trang Gemini (có `SID`, `HSID`, `SAPISID`, `OSID`...).

1. Mở Firefox, đăng nhập `https://gemini.google.com` bằng tài khoản dành cho tạo ảnh. Gõ thử một câu để chắc tài khoản dùng được. Nên dùng cửa sổ riêng tư chỉ đăng nhập đúng tài khoản này.
2. Nhấn **F12** → tab **Mạng** (Network), rồi nhấn **F5** để tải lại trang.
3. Bấm request đầu tiên tên `app`. Trong mục **Tiêu đề yêu cầu** (Request Headers) tìm dòng **Cookie**.
4. Chuột phải vào dòng **Cookie** → **Sao chép giá trị** (Copy Value). Được một dòng dài dạng `SID=...; HSID=...; __Secure-1PSID=...; ...`.
5. Trên Gen Image bấm **Thêm kết nối** → **Gemini**. Đặt tên gọi (có thể bỏ trống), dán dòng vừa chép vào ô **Dòng Cookie**, tích ô chấp nhận rủi ro, nhập mật khẩu của bạn rồi bấm **Thêm tài khoản**.
6. Gateway thử kết nối Gemini ngay. Cookie không dùng được thì trang báo lỗi và không lưu gì.
7. Đóng tab Gemini mà **không đăng xuất** (đăng xuất làm cookie vừa chép hết hiệu lực).

Dùng tiện ích Cookie-Editor thì chọn **Export** → **JSON** trên trang Gemini rồi dán cả đoạn JSON vào ô **Dòng Cookie** cũng được.

Muốn thêm tài khoản Google thứ hai, thứ ba: làm lại các bước trên với tài khoản đó. Không cần tạo thêm container.

### Đổi cookie, kết nối lại, xoá

- Thẻ báo **Cần đăng nhập lại**: bấm **Đổi cookie** trên thẻ, chép lại cả dòng Cookie theo các bước trên rồi dán. Cookie cũ vẫn giữ nếu cookie mới không dùng được.
- **Kết nối lại**: thử lại bằng cookie đang lưu (sau khi Google tạm lỗi).
- **⋯** → **Xoá khỏi gateway**: gỡ tài khoản và cookie khỏi gateway (cần mật khẩu). Ảnh đã tạo vẫn giữ.

## Trạng thái trên thẻ tài khoản

| Trạng thái            | Ý nghĩa                                              | Việc cần làm                                                                |
| --------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------- |
| **Hoạt động**         | Đang dùng được để tạo ảnh.                           | Không cần làm gì.                                                           |
| **Hết lượt**          | Đã hết hạn mức tạm thời. Thẻ ghi giờ dùng lại được.  | Chờ. Ảnh tự chuyển sang tài khoản khác.                                     |
| **Cần đăng nhập lại** | Token hoặc cookie hết hạn, bị đăng xuất.             | ChatGPT: thêm lại bằng Cách 1. Gemini: bấm **Đổi cookie**.                  |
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
