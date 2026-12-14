# Gen Image by noti.vn

Web tự host tạo **ảnh feedback / ảnh UGC** cho sản phẩm bằng tài khoản web ChatGPT và Gemini, ưu tiên điện thoại.

- Từ 1 ảnh sản phẩm ra 1-20 ảnh biến thể, hoặc ghép ảnh đồ vật + nhân vật + ảnh nền + mô tả (có bút tô đồ vật).
- Xuất JPG chất lượng cao kèm EXIF kiểu ảnh chụp điện thoại, chèn logo của bạn lên ảnh.
- Thư viện, link chia sẻ có mật khẩu, kho nhân vật / ảnh nền / logo / prompt mẫu, xác thực 2 bước.
- Cập nhật một chạm trên giao diện (Quản trị -> Cập nhật), có sao lưu và tự quay về bản cũ khi lỗi.

> **English:** self-hosted web app (Next.js + Postgres, Docker) that turns product photos into feedback / UGC-style
> images using your own ChatGPT and Gemini web accounts. Mobile-first UI in Vietnamese, one-command VPS install,
> one-click updates. Licensed AGPL-3.0 with a logo attribution term, see [License](#giấy-phép).

## Cài đặt trên VPS

Trỏ tên miền (bản ghi A) về VPS Ubuntu / Debian, rồi chạy:

```bash
curl -fsSL https://raw.githubusercontent.com/notivn/gen-image-noti/main/install.sh | sudo bash
```

Trình cài tự hỏi tên miền, kiểm tra máy, cài Docker, tải image đã ký của bản phát hành mới nhất và in ra địa chỉ
`/setup` để tạo quản trị viên đầu tiên. Chi tiết: [docs/cai-dat.md](docs/cai-dat.md).

## Tài liệu

| Bài                                    | Nội dung                                     |
| -------------------------------------- | -------------------------------------------- |
| [Cài đặt](docs/cai-dat.md)             | Chuẩn bị VPS, cài một dòng lệnh, lỗi hay gặp |
| [Sử dụng](docs/su-dung.md)             | Tạo ảnh, ghép UGC, Thư viện, logo            |
| [Tài khoản AI](docs/tai-khoan-ai.md)   | Thêm tài khoản ChatGPT / Gemini              |
| [Cập nhật](docs/cap-nhat.md)           | Cập nhật một chạm, cập nhật bằng tay         |
| [Sao lưu & khôi phục](docs/sao-luu.md) | Sao lưu tự động, khôi phục                   |

## Phát triển

```bash
pnpm install --frozen-lockfile
pnpm db:up && pnpm db:migrate   # Postgres dev (Docker) tại 127.0.0.1:5434
pnpm dev                        # http://localhost:3100
pnpm worker:dev                 # worker pg-boss
pnpm lint && pnpm typecheck && pnpm test
```

## Phát hành bản mới

1. Viết `release-notes/vX.Y.Z.md` (text thuần, dòng đầu `Gen Image by noti.vn - phiên bản X.Y.Z`) và thêm mục
   `## Lên bản X.Y.Z (ngày)` vào `docs/cap-nhat.md`, commit lên `main`.
2. Chạy `pnpm release X.Y.Z` (thử trước bằng `--dry-run`): tăng version, tạo tag `vX.Y.Z`, đẩy lên GitHub.
3. Tag kích hoạt [Docker images](.github/workflows/docker.yml): build image amd64 + arm64 lên
   `ghcr.io/notivn/gen-image-noti`, ký cosign, tạo GitHub Release. Các máy chủ đã cài thấy bản mới ở
   Quản trị -> Cập nhật.

## Lưu ý sử dụng

- Ứng dụng tạo ảnh qua **tài khoản web** ChatGPT và Gemini của chính bạn (gateway mã nguồn mở), **không phải API
  chính thức**. Cách dùng này có thể trái điều khoản dịch vụ của OpenAI / Google; tài khoản có thể bị giới hạn hoặc
  khóa. Chỉ dùng với tài khoản bạn sở hữu và tự chịu rủi ro.
- Ảnh do AI tạo. Bạn tự chịu trách nhiệm dùng ảnh đúng pháp luật nơi bạn kinh doanh: không dùng làm đánh giá,
  phản hồi khách hàng giả mạo hay quảng cáo gây hiểu lầm, tôn trọng quyền hình ảnh của người thật.
- Phần mềm cung cấp "nguyên trạng", không bảo hành (xem [LICENSE](LICENSE)).

## Đóng góp

Xem [CONTRIBUTING.md](CONTRIBUTING.md). Lỗi bảo mật báo riêng theo [SECURITY.md](SECURITY.md).

## Giấy phép

Mã nguồn mở theo [GNU AGPL-3.0](LICENSE) kèm điều khoản bổ sung trong [NOTICE](NOTICE):

- Bạn được tự do dùng, sửa, phát triển thêm tính năng và phân phối lại, kể cả dùng cho mục đích thương mại.
- Nếu phân phối bản sửa hoặc cho người khác dùng qua mạng, bạn phải công khai mã nguồn phần đã sửa theo AGPL-3.0.
- Phải **giữ nguyên logo noti.vn và dòng "Gen Image by noti.vn"** trên giao diện ở những chỗ ứng dụng đang hiển
  thị (thanh bên / đầu trang, màn hình đăng nhập và cài đặt). Bạn có thể thêm tên, logo của mình bên cạnh.
- Không được dùng tên, logo noti.vn để ngụ ý noti.vn làm ra hoặc bảo trợ bản sửa của bạn.

Mã của bên thứ ba giữ giấy phép riêng: gateway trong `gateway/` (AGPL-3.0: chatgpt2api, gemini-webapi), thư viện
trong `vendor/` (MIT). Xem [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) và `LICENSE`, `NOTICE`,
`UPSTREAM.md` trong từng thư mục.
