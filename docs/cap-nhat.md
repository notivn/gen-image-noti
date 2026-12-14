# Cập nhật Gen Image

> **Dành cho:** Quản trị viên (cập nhật bằng nút) và người vận hành máy chủ (cập nhật bằng tay khi cần).
> **Bạn nhận được:** Gen Image lên bản mới bằng một nút, có sao lưu tự động trước khi đổi và tự quay về bản cũ nếu lỗi.

Mục **Lên bản X.Y.Z** cuối bài ghi việc cần làm thêm cho từng phiên bản. Bạn đang ở bản cũ thì đọc mọi mục từ bản của bạn trở lên.

## Kiểm tra bản mới

- Tiến trình nền (`worker`) tự hỏi repo [notivn/gen-image-noti](https://github.com/notivn/gen-image-noti) mỗi 6 giờ: bản phát hành (GitHub Releases) mới nhất, chưa có thì tag `vX.Y.Z` cao nhất. Repo nằm ở biến `UPDATE_REPO` trong `.env` (bỏ trống = repo trên).
- Chỉ nhận bản phát hành chính thức dạng `vX.Y.Z`, không nhận bản thử (`-rc`).
- Trang web không gọi GitHub; nó đọc kết quả đã lưu trong cơ sở dữ liệu.
- Muốn kiểm ngay: vào **Quản trị** → **Cập nhật** (`/settings/updates`), bấm **Kiểm tra ngay** (chờ tối đa khoảng 15 giây).

Có bản mới, quản trị viên thấy:

1. Chấm đỏ và nhãn **Có bản mới** ở khối **Phiên bản** cuối thanh bên (điện thoại: trong **Menu**).
2. Thẻ **Có bản cập nhật** ở đầu mọi trang (trừ chính trang Cập nhật): số phiên bản, tối đa 3 dòng đầu ghi chú phát hành, nút **Để sau** (ẩn thẻ cho bản đó trên trình duyệt này) và **Cập nhật ngay** (mở trang Cập nhật).
3. Trang **Cập nhật**: phiên bản đang chạy, bản mới nhất, ghi chú phát hành đầy đủ, trạng thái bộ cập nhật, lịch sử 10 lần cập nhật gần nhất.

Nhân viên chỉ thấy phiên bản đang chạy, không thấy nút cập nhật.

## Cập nhật một chạm

1. Chọn lúc ít người tạo ảnh. Ảnh đang tạo dở được chạy cho xong (tối đa 5 phút), ảnh chưa bắt đầu chờ tới sau khi cập nhật.
2. Mở trang **Cập nhật** (hoặc bấm **Cập nhật ngay** trên thẻ), bấm **Cập nhật lên vX.Y.Z**.
3. Nhập lại mật khẩu quản trị viên, và mã xác thực 2 bước nếu đã bật.
4. Theo dõi các bước hiện trực tiếp trên trang. Thường mất 2-5 phút. Có thể đóng trang, cập nhật vẫn chạy.
5. Xong, trang tự tải lại; khối **Phiên bản** ghi bản mới.

| Bước trên màn hình     | Hệ thống làm gì                                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Tạm dừng tạo ảnh mới   | Ngừng nhận ảnh mới, chờ ảnh đang tạo xong (tối đa 5 phút).                                                       |
| Sao lưu cơ sở dữ liệu  | Ghi `backups/pre-update-YYYYMMDD-HHMMSS.dump` (giữ 3 bản gần nhất). Ảnh không bị đụng tới nên không sao lưu lại. |
| Tải bản mới            | Tải image phiên bản mới và kiểm tra chữ ký số (cosign). Sai chữ ký thì dừng.                                     |
| Cập nhật cơ sở dữ liệu | Chạy migration của bản mới.                                                                                      |
| Khởi động lại ứng dụng | Đổi `APP_VERSION` trong `.env` (giữ `.env.bak`), khởi động lại `web`, `worker` và các gateway đang bật.          |
| Kiểm tra hoạt động     | Chờ web và các gateway trả lời bình thường.                                                                      |
| Quay về bản cũ         | Chỉ hiện khi bước kiểm tra lỗi, xem dưới.                                                                        |

## Khi cập nhật lỗi

- **Lỗi trước bước Khởi động lại** (không tải được image, sai chữ ký, migration lỗi): trang báo lỗi và ghi "Phiên bản đang chạy không bị ảnh hưởng." Bản cũ vẫn chạy, ảnh mới tiếp tục được tạo.
- **Lỗi sau khi khởi động lại**: hệ thống tự **Quay về bản cũ** (trả `APP_VERSION` cũ, khởi động lại, kiểm tra lại). Lịch sử ghi trạng thái đã quay về.
- **Quay về cũng lỗi** (hiếm): trang ghi tên file sao lưu trước cập nhật. Người vận hành khôi phục bằng tay:

```bash
sudo gen-image backups
sudo gen-image restore /opt/gen-image/backups/pre-update-YYYYMMDD-HHMMSS.dump
```

Xem thêm [Sao lưu & khôi phục](sao-luu.md). Gửi nhật ký cho noti.vn: `sudo gen-image logs updater` (chỉ gửi đoạn lỗi, không gửi `.env`).

## Cập nhật bằng tay

Dùng khi trang Cập nhật báo **dịch vụ cập nhật không hoạt động** (updater offline), hoặc khi không vào được web. Trang sẽ hiện sẵn lệnh cần chạy.

```bash
sudo gen-image update-status   # xem bản đang chạy, bản mới nhất
sudo gen-image update 0.2.0    # thay bằng phiên bản muốn lên
```

Lệnh làm các bước chính như nút: sao lưu cơ sở dữ liệu, tải image, chạy migration, khởi động lại, chờ web chạy (lỗi thì trả `APP_VERSION` cũ). Lệnh cũng kiểm tra chữ ký số image (bằng cosign trong image updater) và từ chối hạ xuống phiên bản cũ hơn. Khác nút: không tạm dừng tạo ảnh trước, nên chỉ dùng khi updater không chạy. Kiểm tra lại bằng `sudo gen-image version` và `sudo gen-image status`.

Updater tắt hẳn thì bật lại: `sudo gen-image config`, thêm `updater` vào `COMPOSE_PROFILES`, lưu.

## Repo riêng tư và token

- Repo hoặc image riêng tư cần token GitHub classic (`repo` + `read:packages`). Token nằm ở `UPDATE_GITHUB_TOKEN` trong `.env` (chỉ tiến trình nền dùng) và thông tin đăng nhập Docker trong `/root/.docker-gen-image`.
- Token hết hạn: trang Cập nhật báo không kiểm tra được bản mới. Tạo token mới, sửa `UPDATE_GITHUB_TOKEN` bằng `sudo gen-image config`, rồi đăng nhập lại registry:

```bash
read -rs GH_TOKEN
echo "$GH_TOKEN" | sudo docker --config /root/.docker-gen-image login ghcr.io -u <tên GitHub> --password-stdin
unset GH_TOKEN
```

Repo `notivn/gen-image-noti` và image của nó đã công khai từ 2026-12-14: không cần token nữa. Máy cài trước đó có thể bỏ
token: xoá dòng `UPDATE_GITHUB_TOKEN` bằng `sudo gen-image config`, đăng xuất registry bằng
`sudo docker --config /root/.docker-gen-image logout ghcr.io`, rồi **mới** thu hồi token trên GitHub (Settings → Developer
settings → Personal access tokens). Thu hồi trước khi gỡ khỏi máy thì máy chủ gửi token hỏng, GitHub từ chối và trang Cập nhật báo lỗi. Token classic quyền `repo` đọc được **mọi** repo riêng tư của tài khoản tạo ra
nó, nên đừng để nó nằm trên máy chủ khi không cần.

## Lên bản 0.1.10 (2026-12-14)

- Bấm **Cập nhật ngay**. Không cần thêm biến `.env`, không có migration.
- Mã nguồn mở theo AGPL-3.0 (kèm điều khoản giữ logo noti.vn, xem `NOTICE`).
- Email quản trị mặc định của gateway Gemini đổi thành `admin@example.com` (ứng dụng tự dùng email mới). Muốn giữ email khác: đặt `GEMINI_GATEWAY_ADMIN_EMAIL` trong `.env`.
- Gateway ChatGPT nâng các thư viện có lỗ hổng bảo mật (Pillow 13, Starlette, python-multipart, urllib3, sharp 0.35...).
- Có thể bỏ token GitHub (xem mục trên).
- Quay về 0.1.9 an toàn.
- Image: app (kèm worker), `-updater`, `-gateway-chatgpt`, `-gateway-gemini`, phiên bản 0.1.10.

## Lên bản 0.1.9 (2026-12-12)

- Bấm **Cập nhật ngay**. Không cần thêm biến `.env`, không có migration.
- Gateway ChatGPT ẩn cả cuộc chat của lần tạo ảnh lỗi (khi bật "Ảnh không lưu lịch sử ChatGPT", mặc định bật). Cuộc chat lỗi đã có từ trước: xoá tay trên ChatGPT.
- Quay về 0.1.8 an toàn.
- Image: app (kèm worker), `-updater`, `-gateway-chatgpt`, `-gateway-gemini`, phiên bản 0.1.9.

## Lên bản 0.1.8 (2026-12-12)

- Bấm **Cập nhật ngay**. Không cần thêm biến `.env`, không có migration.
- Sửa lỗi ảnh nhân vật / ảnh nền không được gửi cho AI ở lô ghép nhiều sản phẩm. Ảnh đã lỗi: bấm **Thử lại** sau khi cập nhật.
- Quay về 0.1.7 an toàn.
- Image: app (kèm worker), `-updater`, `-gateway-chatgpt`, `-gateway-gemini`, phiên bản 0.1.8.

## Lên bản 0.1.7 (2026-12-12)

- Bấm **Cập nhật ngay**. Không cần thêm biến `.env`.
- Migration `0014` (cột tỉ lệ riêng của từng ảnh) chạy tự động; ảnh cũ giữ tỉ lệ của lô.
- Quay về 0.1.6 an toàn, nhưng ảnh đặt tỉ lệ khác lô (Tạo tiếp / Sửa) khi chạy lại ở bản cũ sẽ dùng tỉ lệ của lô.
- Image: app (kèm worker), `-updater`, `-gateway-chatgpt`, `-gateway-gemini`, phiên bản 0.1.7.

## Lên bản 0.1.6 (2026-12-12)

- Bấm **Cập nhật ngay**. Không cần thêm biến `.env`.
- Migration `0013` (bảng sản phẩm của lô **Ghép UGC** nhiều sản phẩm) chạy tự động; lô cũ vẫn chạy như trước.
- Gateway Gemini nhận tối đa 8 ảnh tham chiếu (trước là 3). Tùy chọn: đổi bằng `GEMINI_EDIT_MAX_IMAGES` (1-10) trong `.env`, cần chạy `sudo gen-image reinstall` một lần để lấy `docker-compose.yml` mới.
- Quay về 0.1.5 an toàn, nhưng lô nhiều sản phẩm khi chạy lại ở bản cũ chỉ dùng sản phẩm đầu tiên.
- Image: app (kèm worker), `-updater`, `-gateway-chatgpt`, `-gateway-gemini`, phiên bản 0.1.6.

## Lên bản 0.1.5 (2026-12-11)

- Bấm **Cập nhật ngay**. Không cần thêm biến `.env`.
- Migration `0012` (cho phép nhà cung cấp **Ngẫu nhiên**) chạy tự động.
- Quay về 0.1.4 an toàn, nhưng lô và Prompt mẫu đang đặt **Ngẫu nhiên** sẽ không chạy ở bản cũ: đổi về **Tự động** trước khi quay về.
- Image: app (kèm worker), `-updater`, `-gateway-chatgpt`, `-gateway-gemini`, phiên bản 0.1.5.

## Lên bản 0.1.4 (2026-12-11)

- Bấm **Cập nhật ngay**. Không cần thêm biến `.env`, không có migration mới.
- Google không còn nhận riêng `__Secure-1PSID` và `__Secure-1PSIDTS`. Sau khi cập nhật, vào **Tài khoản AI** bấm **Đổi cookie** trên từng tài khoản Gemini và dán **cả dòng Cookie**, xem [Tài khoản AI](tai-khoan-ai.md#thêm-tài-khoản-gemini).
- Tùy chọn: muốn `GEMINI_WEBAPI_LOG_LEVEL` có tác dụng thì chạy `sudo gen-image reinstall` để lấy `docker-compose.yml` mới.
- Quay về 0.1.3 an toàn nhưng tài khoản Gemini sẽ lại không kết nối được.
- Image: app (kèm worker), `-updater`, `-gateway-chatgpt`, `-gateway-gemini`, phiên bản 0.1.4.

## Lên bản 0.1.3 (2026-12-11)

- Bấm **Cập nhật ngay**. Không cần thêm biến `.env`, không có migration mới, quay về 0.1.2 an toàn.
- Sửa lỗi thêm cookie Gemini treo 60 giây; log gateway Gemini không còn ghi giá trị cookie. Đã từng gửi log cho người khác thì đăng xuất phiên Google đó và lấy cookie mới.
- Tùy chọn: `GEMINI_WEBAPI_LOG_LEVEL` (mặc định `INFO`) đổi mức log của gateway Gemini.
- Image: app (kèm worker), `-updater`, `-gateway-chatgpt`, `-gateway-gemini`, phiên bản 0.1.3.

## Lên bản 0.1.2 (2026-12-10)

- Bấm **Cập nhật ngay**. Không cần thêm biến `.env`.
- Migration `0011` (cột prompt riêng cho ảnh tạo thêm, tối đa 100 ảnh mỗi lô) chạy tự động.
- Quay về 0.1.1 an toàn. Ảnh tạo thêm còn đang chờ lúc quay về sẽ chạy bằng mô tả gốc của lô.
- Image: app (kèm worker), `-updater`, `-gateway-chatgpt`, `-gateway-gemini`, phiên bản 0.1.2.

## Lên bản 0.1.1 (2026-12-10)

- Bấm **Cập nhật ngay**. Không cần thêm biến `.env`, không có migration mới, quay về 0.1.0 an toàn.
- File cấu hình mới (Caddyfile, docker-compose.yml) không tự đổi khi cập nhật bằng nút. Muốn có bản sửa lỗi bỏ trống email và Cloudflare Tunnel: sau khi cập nhật chạy `sudo gen-image reinstall`.
- Chuyển sang Cloudflare Tunnel: gỡ (`sudo gen-image uninstall`) rồi cài lại, xem [Cài đặt](cai-dat.md#cloudflare-tunnel).
- Image: app (kèm worker), `-updater`, `-gateway-chatgpt`, `-gateway-gemini`, phiên bản 0.1.1.

## Lên bản 0.1.0 (2026-12-10)

- Bản phát hành đầu tiên, chưa có bản cũ để cập nhật lên. Cài mới bằng trình cài một dòng lệnh, xem [Cài đặt](cai-dat.md).
- `.env` do trình cài tạo, không cần thêm biến nào.
- Migration `0000` đến `0010` (tạo toàn bộ cơ sở dữ liệu) chạy tự động lúc cài.
- Không có bản cũ để quay về.
- Image: app (kèm worker), `-updater`, `-gateway-chatgpt`, `-gateway-gemini` của `ghcr.io/notivn/gen-image-noti`, phiên bản 0.1.0.
