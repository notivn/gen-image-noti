# Bảo mật / Security

## Báo lỗ hổng

**Đừng mở issue công khai cho lỗ hổng bảo mật.** Hãy báo riêng qua GitHub:
[Report a vulnerability](https://github.com/notivn/gen-image-noti/security/advisories/new)
(tab Security -> Advisories -> Report a vulnerability).

Nên kèm: phiên bản (Quản trị -> Cập nhật, hoặc `package.json`), các bước tái hiện, ảnh hưởng bạn thấy được,
và cách khắc phục nếu có. Vui lòng không gửi token, cookie hay dữ liệu thật của khách trong báo cáo.

Chúng tôi sẽ phản hồi sớm nhất có thể, thống nhất với bạn thời điểm công bố, và ghi công nếu bạn muốn.

Please report security issues privately through GitHub's "Report a vulnerability" button (link above), not in
public issues. Vietnamese or English are both fine.

## Phiên bản được hỗ trợ

Chỉ bản phát hành mới nhất (`vX.Y.Z` mới nhất trên trang Releases) nhận bản vá bảo mật. Máy chủ đã cài cập nhật
một chạm ở Quản trị -> Cập nhật.

## Phạm vi

Trong phạm vi:

- Ứng dụng web (`src/`), worker, trình cài `install.sh`, bộ cập nhật (`scripts/updater*`).
- Link chia sẻ ảnh `/s/<token>` (mô hình mối đe dọa: `.agents/references/share-links.md`).
- Phần do dự án này viết trong `gateway/` (Dockerfile, `patches/`, `deps/`, `gateway/gemini/`, `gateway/raiw/`).

Ngoài phạm vi (báo cho dự án gốc):

- Mã nguồn upstream trong `gateway/chatgpt/upstream/` (chatgpt2api), thư viện `gemini-webapi`,
  `vendor/gemini-watermark-remover/`, và các gói cài qua pnpm / pip / npm.
- Việc ChatGPT / Gemini khóa hoặc giới hạn tài khoản (gateway dùng tài khoản web, không phải API chính thức).

## Thiết kế liên quan

- Token ChatGPT, cookie Gemini chỉ nằm trong gateway; ứng dụng chỉ lưu mã tham chiếu (`gateway_ref`).
- Gateway chỉ nghe trong mạng Docker nội bộ (và `127.0.0.1` để gỡ lỗi), không mở ra Internet.
- Bí mật trong cơ sở dữ liệu được mã hóa bằng `ENCRYPTION_KEYS`; nhật ký hoạt động che token / cookie.
