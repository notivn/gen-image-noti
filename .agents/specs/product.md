# Đặc tả sản phẩm: Gen Image Noti (tên tạm)

> Dành cho: mọi agent trước khi làm tính năng. Đây là nguồn sự thật về **cái gì** cần làm.
> Cách làm ở `architecture.md`; chi tiết kỹ thuật ở `.agents/references/*`.
> Cập nhật file này khi chủ dự án đổi yêu cầu (ghi ngày ở mục Lịch sử).

## 1. Mục tiêu

Web tự host (VPS, Docker) giúp đội marketing tạo nhanh **ảnh feedback / ảnh UGC** cho sản phẩm:

- Từ **1 ảnh gốc** tạo ra **1-20 ảnh** biến thể (người dùng chọn số lượng).
- **Ghép ảnh UGC**: ảnh đồ vật (1-6 sản phẩm, vd áo + quần + túi + giày; từ 2 sản phẩm thì mỗi ảnh bắt buộc tô
  đúng món) + ảnh nhân vật + mô tả → ảnh nhân vật đang dùng / mặc các đồ vật đó.
- Tạo ảnh qua **tài khoản web ChatGPT và Gemini** (gateway), mỗi ảnh một **cuộc trò chuyện tạm thời**
  (không làm đầy lịch sử chat của tài khoản).
- Ảnh ra **tự xử lý**: gỡ watermark Gemini, xóa metadata AI (C2PA/EXIF/XMP), ghi metadata ngẫu nhiên
  kiểu ảnh chụp điện thoại, xuất `.jpg` chất lượng cao, giữ độ phân giải.
- **Chèn logo** đặt tự do trên ảnh (bắt dính lưới 6x6 và chính giữa), opacity chỉnh được.
- Giao diện theo **style noti**, **ưu tiên điện thoại**, dễ dùng, nhóm chức năng liên quan với nhau.
- **Kiểm tra & cập nhật phiên bản** ngay trên giao diện.

Giới hạn trung thực (ghi trong UI và tài liệu, không hứa quá):

- SynthID (watermark vô hình trong pixel của Google/OpenAI): **gỡ tùy chọn** bằng cách vẽ lại ảnh qua
  diffusion (raiw-gateway), mặc định tắt, **chỉ bật được khi máy chủ có GPU NVIDIA**. Có thể làm đổi chi
  tiết nhỏ. Lỗi thì giữ ảnh gốc. UI ghi đúng việc đã làm; không ghi "100% không còn dấu AI".
- JPG là nén mất dữ liệu; dùng quality 95, 4:4:4, không resize để mắt thường không thấy khác biệt.

## 2. Vai trò

| Vai trò | Quyền                                                                                                                                                                                         |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin` | Mọi thứ: tạo ảnh, quản lý Prompt mẫu, Logo (vị trí ô + opacity mặc định), Nhân vật, Tài khoản AI, Người dùng, Cài đặt xử lý ảnh, Cập nhật phiên bản                                           |
| `staff` | Tạo ảnh, xem/tải/xóa ảnh của mình (tùy cài đặt: xem ảnh của cả đội), dùng Prompt mẫu/Logo/Nhân vật có sẵn, thêm Nhân vật mới (nếu admin cho phép), chèn logo bằng preset (không đổi vị trí ô) |

Admin đầu tiên tạo ở `/setup` bằng `SETUP_TOKEN`. Trang quản trị trả 404 với staff.

## 3. Kiến trúc thông tin (IA)

Nhóm theo việc người dùng làm: **Tạo → Xem kết quả → Tài nguyên dùng lại → Quản trị**.

| Khu       | Đường dẫn                                    | Mobile tab | Nội dung                                                                                                                                                                                               |
| --------- | -------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tổng quan | `/`                                          | Tab 1      | Nút "Tạo ảnh mới", lô gần đây (đang chạy có tiến độ), sức khỏe tài khoản AI (admin), thẻ cập nhật (admin)                                                                                              |
| Tạo ảnh   | `/studio`                                    | Tab 2      | `SegmentedControl`: **Feedback từ ảnh gốc** / **Ghép UGC**                                                                                                                                             |
| Thư viện  | `/library`, `/library/[batchId]`             | Tab 3      | Danh sách lô → lưới ảnh, lightbox, tải, chèn logo, tạo lại/tạo thêm                                                                                                                                    |
| Kho       | `/assets?tab=characters\|backgrounds\|logos` | Tab 4      | Nhân vật, Ảnh nền, Logo (Prompt mẫu chuyển sang Quản trị; staff chọn mẫu trong Tạo ảnh)                                                                                                                |
| Menu      | sheet                                        | Tab 5      | Tài khoản, Quản trị (admin), Phiên bản, Giao diện, Đăng xuất                                                                                                                                           |
| Quản trị  | `/settings/*`                                | qua Menu   | Prompt mẫu, Tài khoản AI, Xử lý ảnh, Người dùng, Bảo mật, Cập nhật                                                                                                                                     |
| Hướng dẫn | `/guide`                                     | qua Menu   | Các bước nên làm theo thứ tự (nhân vật mẫu trước, ảnh nền nếu cần đồng bộ bối cảnh, prompt mẫu + sao, tạo ảnh, thư viện, logo), tiến độ thật của người dùng, phần quản trị (admin), câu hỏi thường gặp |

Desktop: sidebar nhóm "Làm việc" (Tổng quan, Tạo ảnh, Thư viện), "Tài nguyên" (Kho), "Quản trị".

## 4. Tính năng chi tiết

### 4.1 Tạo ảnh: Feedback từ ảnh gốc

Bố cục kiểu phần mềm sửa ảnh, **giống hệt nhau ở 2 chế độ** (4.1 và 4.2). Desktop từ `xl` (1280px) chia 3 cột:
**cột 1** ảnh (mục 1), **cột 2** Thành phần + Ghi chú / Mô tả (mục 2-3), **cột 3** bảng Xuất ảnh dính (sticky,
chân bảng là nút tạo; mục 4-5); 3 cột cao bằng nhau, lấp đầy phần còn lại của màn hình (khung ảnh và ô chữ
giãn theo), độ rộng chia theo tỉ lệ để màn rất rộng (2K, 4K) vẫn cân đối; nút chọn chế độ nằm cạnh tiêu đề trang. Từ `lg` tới dưới `xl`: cột 1 và 2 xếp chồng bên trái, Xuất ảnh
bên phải. Mobile: một cột theo đúng thứ tự dưới đây + thanh dính đáy. Thứ tự ô Thành phần ở cả 2 chế độ: Prompt
mẫu, (Nhân vật), Ảnh nền; ô chữ ở cả 2 chế độ có chip gợi ý nhanh.

1. **Canvas ảnh gốc** (bắt buộc, 1 ảnh): khung cao cố định, ảnh nằm giữa (không kéo giãn hết bề ngang), bấm
   để phóng to, góc dưới hiện kích thước ảnh; thanh công cụ dưới khung: "Tô đồ vật" (tùy chọn,
   `MaskPainter`), "Đổi ảnh", "Bỏ ảnh". Chưa có ảnh: dropzone lấp đầy khung (chọn từ máy / chụp ảnh trên mobile).
2. **Thành phần**: mỗi phần phụ là 1 ô gọn (ảnh nhỏ bấm phóng to, tên lựa chọn, 1 dòng thông tin, "Bắt buộc"
   khi còn trống, nút x với phần không bắt buộc). Bấm ô mở **bảng chọn** (bottom sheet trên mobile, hộp
   thoại rộng trên desktop; chọn từ Kho là đóng luôn, tải ảnh mới thì bấm "Xong"; đang tải ảnh không đóng được):
   - **Prompt mẫu** (bắt buộc): thẻ gọn 1 / 2 / 3 cột, mỗi thẻ có tên, mô tả, nhãn, số biến thể, ảnh minh
     họa (nếu admin đặt). Từ 7 mẫu trở lên có ô tìm (tên, mô tả, nhãn; không dấu cũng khớp) + chip lọc theo
     nhãn (chọn nhiều = phải có **đủ** các nhãn). Bấm biểu tượng mắt để đọc nội dung (staff chỉ đọc).
     **Gắn sao**: mỗi người tự gắn sao mẫu hay dùng (bảng `prompt_template_stars`, riêng từng tài khoản, không
     ghi nhật ký hoạt động); mẫu gắn sao lên đầu (nhóm "Đã gắn sao") và mẫu mặc định khi mở trang là mẫu gắn
     sao đầu tiên.
   - **Ảnh nền** (không bắt buộc, xem 4.7b).
3. **Ghi chú thêm** (tùy chọn): textarea ngắn + chip gợi ý (nữ 25-30 tuổi, bối cảnh văn phòng...).
4. **Bảng "Xuất ảnh"**: số lượng (stepper 1-20 + chip nhanh 1 / 4 / 8 / 12 / 20, mặc định theo Prompt mẫu),
   tỉ lệ khung (1:1, 4:5, 3:4, 9:16, 16:9); **Tùy chọn nâng cao** (thu gọn): nhà cung cấp (Tự động / Ngẫu nhiên /
   ChatGPT / Gemini; Ngẫu nhiên = mỗi ảnh một kết nối chọn ngẫu nhiên, 1 ảnh/kết nối/lúc), **Logo** (không / chọn preset logo), metadata.
5. **Nút "Tạo N ảnh"** (`brand`, dính đáy trên mobile, chân bảng cài đặt trên desktop) + dòng ước tính
   "Khoảng 3-8 phút với 2 tài khoản".

Sau khi bấm: chuyển ngay sang `/library/[batchId]` với lưới N ô skeleton, ô nào xong hiện ảnh ngay
(không chờ đủ lô). Có thể rời trang, lô vẫn chạy nền; tab Thư viện có badge số lô đang chạy.

### 4.2 Tạo ảnh: Ghép UGC (đồ vật + nhân vật)

Chi tiết luồng, bút tô, cách ghép prompt: `.agents/references/ugc-compose.md`. Cùng bố cục 4.1: canvas
**Ảnh đồ vật (+ tô đồ vật)** → Thành phần: **Nhân vật** (bắt buộc, từ Kho hoặc tải mới), **Ảnh nền**, **Prompt
mẫu** loại UGC (không bắt buộc) → **Mô tả ảnh tạo ra** → bảng Xuất ảnh như 4.1. Không còn Stepper 1/2/3: ô còn
thiếu hiện "Bắt buộc" và báo lỗi ngay trên ô.

### 4.3 Bút tô đồ vật (MaskPainter)

Dùng ở 4.1 (tùy chọn) và 4.2 (khuyến nghị). Yêu cầu chi tiết ở `ugc-compose.md`: vẽ bằng ngón tay,
tẩy, cỡ bút, hoàn tác/làm lại, 2 ngón zoom/pan, mask đúng kích thước ảnh gốc.

### 4.4 Thư viện & xem ảnh

- `/library`: danh sách lô (thẻ: thumbnail 4 ảnh đầu, chế độ, prompt mẫu, số ảnh xong/tổng, trạng thái,
  thời gian, người tạo). Lọc: chế độ, trạng thái, người tạo (admin), khoảng ngày. Mobile: 1 cột thẻ.
- **Tên lô, thư mục, thẻ** (quản lý tập trung):
  - Tên hiển thị = tên tự đặt (`generation_batches.name`, 1-120 ký tự) nếu có, không thì tên prompt mẫu, không
    thì "Lô ảnh". Xoá tên = quay về tên mặc định. Ô tìm kiếm tìm cả tên tự đặt.
  - **Thư mục** (`batch_folders`) dùng chung cả đội: ai đăng nhập cũng tạo được và xếp lô của mình vào; chỉ
    người tạo thư mục hoặc admin đổi tên / xoá. Tên thư mục duy nhất không phân biệt hoa thường, 1-60 ký tự.
    Xoá thư mục không xoá lô: lô về "Chưa phân loại". Mỗi lô ở tối đa 1 thư mục.
  - **Thẻ** (`batch_tags`): chữ tự do, gộp khoảng trắng, 1-30 ký tự, tối đa 10 thẻ/lô, trùng (không phân
    biệt hoa thường) thì giữ cách viết đầu tiên. Gợi ý = thẻ đã có trên các lô người xem thấy.
  - Chỉ người tạo lô hoặc admin đổi tên / chuyển thư mục / sửa thẻ của lô (trang lô: **Thêm → Sửa thông tin
    lô**, hoặc nút cùng tên trong "Chi tiết lô"). Mọi thay đổi ghi nhật ký hoạt động (`batch.rename`,
    `batch.move`, `batch.tag`, `batch_folder.create|rename|delete`).
  - `/library` có nút **Thư mục** (tạo / đổi tên / xoá, bấm tên thư mục để lọc), lọc theo thư mục (Mọi thư
    mục / Chưa phân loại / từng thư mục, có số lô) và theo thẻ (chọn nhiều, lô phải có **đủ** các thẻ đã chọn).
    Bộ lọc nằm trên URL (`?folder=`, `?tag=a&tag=b`).
  - Kiểu xem **Lưới / Danh sách** (`?view=list`). Danh sách: ảnh đầu vào nhỏ, tên, thẻ, thư mục, số ảnh +
    trạng thái, người tạo (khi xem cả đội), ngày giờ tạo `dd/MM/yyyy HH:mm` theo `APP_TIMEZONE`. Điện thoại:
    mỗi lô là một hàng xếp dòng, không cần cuộn ngang. Thẻ lưới cũng hiện ngày giờ tạo tuyệt đối (kèm "x phút
    trước"), thư mục và thẻ.
- `/library/[batchId]`: thông tin lô (thu gọn được: ảnh gốc, đồ vật, nhân vật, prompt cuối) + lưới ảnh
  (mobile 2 cột, tablet 3, desktop 4-5). Mỗi ô: trạng thái (đang chờ / đang tạo / đang xử lý / xong / lỗi
  có lý do + "Thử lại").
- **Bấm ảnh → lightbox** (yêu cầu ở `noti-design-system.md`): pinch/double-tap zoom, vuốt chuyển ảnh.
- Chọn nhiều (nhấn giữ trên mobile / checkbox trên desktop) → thanh hành động: **Tải về** (1 ảnh: `.jpg`;
  nhiều: `.zip`), **Chèn logo**, **Xóa**.
- **"Tạo tiếp"** (`extend-dialog.tsx`, `extendBatchAction` → `generation/batch-extend.ts`): thêm 1-20 ảnh
  vào CHÍNH lô đó (tối đa `BATCH_TOTAL_MAX` = 100 ảnh/lô), cùng ảnh đầu vào / nhân vật / ảnh nền / nhà cung cấp /
  logo. Tỉ lệ, Prompt mẫu (cùng chế độ) và Ghi chú thêm (Feedback) / Mô tả ảnh tạo ra (Ghép UGC) bắt đầu từ ảnh
  mới nhất và sửa được; sửa prompt thì lưu trên từng ảnh mới (`generation_items.prompt_override`, `template_id`,
  `user_note`, `scene_text`), tỉ lệ khác lô lưu ở `generation_items.aspect` (null = tỉ lệ lô; runner dùng
  `coalesce`), ảnh cũ và thông tin lô giữ nguyên. Biến thể chưa dùng trong lô được ưu tiên. Ảnh mới nối sau `idx`
  lớn nhất, `count` tăng, lô quay lại đang chạy. Nút brand khi lô xong; khi lô có ảnh lỗi là nút viền cạnh
  "Thử lại N ảnh lỗi"; lúc lô đang chạy nằm trong menu Thêm. "Chi tiết lô" liệt kê từng prompt đã sửa kèm số ảnh
  và mọi tỉ lệ. Nhật ký `batch.extend`. Dùng chung hạn mức tạo lô mỗi giờ.
- **Ảnh lỗi tạo lại tại chỗ** (cùng số thứ tự, không tạo lô mới): "Thử lại" (`retryItems`) và "Sửa"
  (`editRetryItemAction` → `editRetryItem`: cùng hộp thoại, không có số lượng, bắt đầu từ prompt của chính ảnh đó,
  đổi được tỉ lệ / mẫu / mô tả; đổi mẫu thì chọn biến thể mới của mẫu đó). Mọi mã lỗi đều thử lại được, kể cả
  `content_policy` / `no_image` (khi đó nút "Sửa" đứng trước). Nút brand khi lô xong mà có ảnh lỗi: "Thử lại N
  ảnh lỗi" cho mọi ảnh lỗi. Không còn chuyển sang Tạo ảnh để "Sửa mô tả và tạo lại". Nhật ký `item.retry`
  (`edited: true` cho "Sửa").
- "Tạo lại với cài đặt này" (lô MỚI qua /studio?from=) và "Tạo lại ảnh lỗi".
- Ảnh tải lên (gốc, đồ vật, nhân vật) cũng bấm được để phóng to ở mọi nơi.
- Trên mobile, "Tải về" dùng Web Share API (`navigator.share({ files })`) khi có để lưu thẳng vào
  Ảnh/Photos; không có thì tải file thường.

### 4.4b Link chia sẻ ảnh

- Ở trang lô: menu ảnh (hoặc thanh lightbox) → **Tạo link chia sẻ** (chỉ chủ lô hoặc admin, ảnh đã xong). Hộp
  thoại cho chọn:
  - **Ai được xem**: _Người có tài khoản_ (phải đăng nhập), _Công khai_ (ai có link), _Cần mật khẩu_ (8-128 ký tự).
  - **Thời hạn** (độc lập với chế độ, mặc định 24 giờ): không hết hạn, 1 giờ, 24 giờ, 7 ngày hoặc tuỳ chỉnh N
    phút/giờ/ngày (5 phút đến 365 ngày).
  - **Cho tải ảnh** (bật mặc định).
- Tạo xong: ô link + **Sao chép**, **Gửi link** (chia sẻ của điện thoại khi có), **Mở link**. Hộp thoại cũng liệt kê
  các link đang có của ảnh đó (sao chép, thu hồi). Tối đa 20 link chưa thu hồi / ảnh.
- **Trang quản lý `/library/shares`** (menu "Link chia sẻ"): ảnh nhỏ, tên lô, chế độ, hạn, người tạo (admin), ngày
  tạo, lượt xem, lần xem gần nhất; lọc Tất cả / Đang hoạt động / Hết hạn / Đã thu hồi (`?status=`). Hành động: sao chép, mở, sửa
  (chế độ / mật khẩu / hạn / cho tải), mở lô, **Thu hồi** (link chết ngay, dòng giữ lại "Đã thu hồi"), **Xoá**.
  Nhân viên thấy link mình tạo; admin thấy mọi link.
- **Trang xem `/s/<token>`**: tối giản, ảnh vừa màn hình, bấm để phóng to, nút "Tải ảnh" nếu cho tải; không có menu
  app, không có thông tin nội bộ (tên lô, người tạo, prompt). Link không tồn tại / hết hạn / đã thu hồi / ảnh hoặc lô đã
  xoá: cùng một trang "Link không còn hiệu lực".
- Link luôn hiện **bản ảnh hiện tại** (chèn logo sau đó thì người xem thấy bản có logo). Xoá ảnh / lô, khoá tài khoản
  người tạo → link chết.
- Nhật ký hoạt động: `share.create|update|revoke|delete` (không ghi token, mật khẩu). Bảo mật:
  `.agents/references/share-links.md`.

### 4.5 Chèn logo

- Kho → Logo (admin): tải PNG/SVG có nền trong suốt, đặt tên, **đặt vị trí tự do** trên ảnh mẫu (kéo logo,
  bấm vào ảnh, phím mũi tên, hoặc căn nhanh trái/giữa/phải và trên/giữa/dưới; tự bắt dính vào tâm ô, đường
  giữa 2 ô và chính giữa ảnh; có thanh trượt ngang/dọc), **opacity** (slider 0-100%), **kích thước** (% ô
  lưới 6x6), lề. Lưu thành _preset_.
  Có thể đặt 1 preset mặc định.
- Dùng: lúc tạo (tùy chọn nâng cao) hoặc sau khi tạo (thư viện → chọn ảnh → Chèn logo → chọn preset →
  xem trước trên ảnh thật → Áp dụng). Admin được kéo logo tới vị trí khác / đổi opacity ngay lúc áp dụng;
  staff chỉ chọn preset.
- Áp logo tạo **phiên bản mới** từ master sạch (không nén chồng), giữ bản không logo; có thể gỡ logo.
- Công thức tọa độ dùng chung cho preview và xuất file (`image-pipeline.md`).

### 4.6 Prompt mẫu (admin chỉnh sửa)

- Trang **Quản trị → Prompt mẫu** (`/settings/prompts`, chỉ admin): danh sách mọi mẫu (lọc chế độ, tìm, nhãn,
  "Chỉ mẫu gắn sao"), mỗi dòng có sao (theo từng tài khoản, mẫu gắn sao lên đầu, nhóm "Đã gắn sao"), công tắc
  bật/tắt, menu Sửa / Chạy thử 1 ảnh / Nhân bản / Xoá; nút chính "Thêm prompt mẫu". Trình sửa ở
  `/settings/prompts/new` và `/settings/prompts/[id]` (sao cạnh tiêu đề). Link cũ `/assets/prompts*` và
  `/assets?tab=prompts` chuyển hướng (staff về Kho); staff chỉ chọn mẫu trong Tạo ảnh.
- Trường: tên, mô tả ngắn, chế độ (`feedback` | `compose`), nội dung prompt (có biến `{{note}}`,
  `{{scene}}`, `{{aspect}}`), **danh sách biến thể** (mỗi dòng 1 biến thể: góc chụp/bối cảnh/ánh sáng/
  người), số lượng mặc định, tỉ lệ mặc định, nhà cung cấp ưu tiên, ảnh minh họa, bật/tắt, thứ tự.
- Có nút "Chạy thử 1 ảnh" (admin) để kiểm prompt trước khi lưu.
- Lịch sử sửa (ai, khi nào, nội dung cũ) và khôi phục bản cũ.
- **Nhãn** (`prompt_templates.tags`, tối đa 8): bộ nhãn cố định ở `src/lib/prompt-tags.ts`, 3 nhóm: Giới
  tính (Nữ / Nam / Unisex), Ngành hàng (thời trang, chăm sóc da, trang điểm...), Cách dùng (mặc, bôi lên da,
  xịt, uống...). Dùng để lọc ở Tạo ảnh.
- Seed sẵn 8 prompt mẫu khởi đầu (cài mới) + **thư viện 54 mẫu** (`src/server/seed/prompt-library.ts`:
  39 feedback + 15 ghép UGC, theo giới tính / ngành hàng / cách dùng). Thư viện được thêm vào DB có sẵn ở
  lần mở trang đầu tiên, mỗi mẫu 1 lần (ghi `metadata.seed` vào nhật ký): admin xoá mẫu nào thì mẫu đó không
  quay lại; nhãn admin đã sửa không bị ghi đè.

### 4.7 Nhân vật

- Kho → Nhân vật: lưới ảnh vuông; thêm (1-12 ảnh mẫu nhiều dáng + tên + nhãn giới tính/độ tuổi/phong
  cách), sửa (tên, nhãn, thêm/bớt ảnh mẫu, đổi ảnh đại diện), ẩn. Mỗi ảnh tạo ra lấy ngẫu nhiên 1 ảnh mẫu
  (chia đều trong lô, tạo lại giữ dáng cũ). Giới hạn 12 ảnh là "Tạm dùng" (`CHARACTER_IMAGES_MAX`).
- **6 nhân vật mẫu có sẵn** (chủ dự án 2026-12-10): bản cài mới tự có 6 nhân vật trong Kho (Dáng nam 1, Chân
  dung nam 1, Dáng nữ 1 tóc thẳng, Dáng nữ 2 tóc xoăn, Chân dung nữ 1 tóc thẳng, Chân dung nữ 2 tóc xoăn; ảnh ở
  `seed/characters/`, danh sách ở `src/server/seed/characters.ts`). Cài 1 lần khi mở Kho / Tạo ảnh lần đầu; nhân
  vật mẫu admin đã xoá không bị thêm lại. Không ai sở hữu (`created_by` null): admin sửa / xoá, staff dùng.
- **Danh mục nhãn nhân vật** (`character_tags`): nút "Quản lý nhãn" ở Kho → Nhân vật tạo nhiều nhãn một lần
  (cách nhau dấu phẩy), xem số nhân vật đang dùng. Ai đăng nhập cũng thêm được nhãn; chỉ admin đổi tên / xoá
  (đổi tên / xoá áp luôn lên các nhân vật đang gắn). Quyền này là "Tạm dùng". Trong hộp thoại thêm / sửa nhân
  vật: bấm chip để tích nhãn có sẵn, hoặc gõ nhãn mới (tự vào danh mục khi lưu; trùng không phân biệt hoa
  thường thì dùng cách viết của danh mục). Lưới Kho có ô tìm + chip lọc nhãn.
- Chọn nhân vật trong luồng Ghép UGC: lưới ảnh nhỏ 3-6 cột (tên + số dáng đè lên ảnh, nút phóng to xem mọi
  ảnh mẫu), từ 6 nhân vật có ô tìm (tên, nhãn) + chip lọc nhãn, hiện 11 nhân vật rồi "Hiện thêm" (nhân vật
  đang chọn luôn hiện); tải nhân vật mới ngay trong luồng (tùy chọn "Lưu vào Kho").

### 4.7b Ảnh nền

- Kho → Ảnh nền (`/assets?tab=backgrounds`): quản lý y như Nhân vật: 1-12 góc chụp của cùng một nơi + tên +
  nhãn (danh mục nhãn riêng, "Quản lý nhãn"), sửa / đổi ảnh đại diện, xoá (đã dùng trong lô thì ẩn), ô tìm +
  chip lọc nhãn. Staff thêm được, sửa / xoá ảnh nền của mình (giống nhân vật, "Tạm dùng").
- Tạo ảnh: mục **Ảnh nền** (không bắt buộc, cả Feedback và Ghép UGC): "Không dùng ảnh nền" (mặc định), chọn
  từ Kho, hoặc tải ảnh nền mới (tuỳ chọn "Lưu vào Kho"). AI được yêu cầu đặt ảnh vào đúng không gian đó.
  Mỗi ảnh của lô lấy ngẫu nhiên 1 góc chụp. Nút "Dùng để tạo ảnh" ở Kho mở `/studio?background=<id>`.
- Trang lô hiện ảnh nền trong "Ảnh đầu vào"; "Tạo lại với cài đặt này" giữ ảnh nền.

### 4.8 Tài khoản AI (admin)

- Trang không hiện sẵn khung nào: nút brand **"Thêm kết nối"** mở hộp chọn ChatGPT / Gemini (ô bị khoá kèm lý do
  khi gateway chưa bật / mất kết nối). Chưa có kết nối nào thì nút nằm trong empty state. Khung của nhà cung cấp chỉ
  hiện khi đã có ít nhất 1 kết nối. Thêm được nhiều kết nối; mỗi ảnh tự chọn kết nối đang sẵn sàng, kết nối lỗi /
  hết lượt thì worker tự chuyển sang kết nối còn lại.
- Thẻ cho mỗi tài khoản: nhà cung cấp, tên gọi, email che bớt, gói, trạng thái (Đang chạy / Hết hạn mức
  đến HH:MM / Cần đăng nhập lại / Bị chặn tạm), số ảnh hôm nay, bật/tắt, ưu tiên.
- Thêm ChatGPT: **"Đăng nhập OpenAI"** (khuyên dùng: mở link tab mới → dán nguyên URL
  callback, tài khoản tự gia hạn) hoặc **"Dán access token"** (lấy ở `chatgpt.com/api/auth/session`, cảnh
  báo "không tự gia hạn, hết hạn dd/MM"). Thẻ hiện "Tự gia hạn" / "Hết hạn dd/MM", hạn mức ảnh, lỗi gần
  nhất; nút "Gia hạn ngay" chỉ cho tài khoản tự gia hạn. Công tắc "Ảnh không lưu lịch sử ChatGPT" (bật).
- Gemini (1 gateway giữ nhiều tài khoản Google, 1 thẻ cho mỗi tài khoản): thêm bằng cách dán cookie (cả dòng
  Cookie, JSON Cookie-Editor, cookies.txt hoặc chỉ `__Secure-1PSID`) + tên gọi tuỳ chọn + nút "Mở Gemini" +
  hướng dẫn F12 (khuyên Firefox); gateway thử kết nối trước khi lưu. Trên thẻ: "Đổi cookie", "Kết nối lại",
  "Xoá khỏi gateway" (cần mật khẩu). Extension "Noti Gemini Sync" vẫn được gateway nhận nhưng trang không còn
  hiện token extension.
- Gateway không chạy → thẻ báo "Dịch vụ chưa chạy" + nút Thử lại, trang không vỡ.
- Hộp rủi ro bắt buộc đọc + tích xác nhận: dùng không chính thức, có thể bị khóa, dùng
  tài khoản riêng, tắt Memory/Activity.
- "Kiểm tra", "Đăng nhập lại", "Tải danh sách model", chọn model mặc định.
- Token/cookie chỉ nằm trong gateway; app chỉ lưu `gateway_ref`.

### 4.9 Cài đặt xử lý ảnh (admin)

- Chất lượng JPG (mặc định 95), giữ master PNG (bật).
- Hồ sơ thiết bị cho metadata ngẫu nhiên (danh sách Make/Model..., bật/tắt từng hồ sơ), khoảng ngày lùi.
- Kích thước ảnh tối đa gửi lên AI.
- Thời gian giữ ảnh (mặc định giữ mãi; tùy chọn tự xóa sau N ngày).

### 4.10 Phiên bản & cập nhật

Theo `.agents/references/update-system.md`: hiển thị phiên bản ở sidebar/Menu, thẻ "Có bản cập nhật"
trên Tổng quan (admin), trang `/settings/updates`, cập nhật 1 chạm có sao lưu và tự quay về khi lỗi.

## 5. Yêu cầu UX bắt buộc

- **Mobile trước**: thiết kế và kiểm thử ở 390x844 trước, rồi 768 và 1440. Không có thao tác nào chỉ làm
  được trên desktop.
- Vùng chạm >= 40px (nút chính 44px); chữ nội dung >= 14px (input 16px để iOS không zoom).
- Nút hành động chính dính đáy khi form dài (mobile), tránh bàn phím và safe-area.
- Mọi ảnh bấm được để phóng to.
- Trạng thái rõ ràng ở mọi bước: đang tải lên (%), đang xếp hàng (vị trí), đang tạo, đang xử lý, xong, lỗi.
- Không mất dữ liệu form khi lỡ rời trang (giữ nháp trong `sessionStorage`), cảnh báo khi rời trang lúc
  đang tải ảnh lên.
- Kết quả hiện dần (streaming từng ảnh), không bắt chờ cả lô.
- Mỗi trang 1 nút `brand`. Empty state luôn có 1 hành động tiếp theo.
- Dark mode đầy đủ. Tôn trọng reduced-motion / reduced-transparency.
- Truy cập: label cho mọi input, `alt` cho ảnh (tự sinh: "Ảnh 3/8 - Feedback mỹ phẩm"), focus ring, điều
  hướng bàn phím trong lightbox.

## 6. Ngoài phạm vi (giai đoạn đầu)

- Thanh toán, đa doanh nghiệp (multi-tenant), API công khai, tạo video.
- Đăng ảnh tự động lên mạng xã hội.

## 7. Lịch sử

- 2026-12-09: bản đầu, từ yêu cầu của chủ dự án.
- 2026-12-09: đổi nguồn gateway ChatGPT/Gemini + xóa watermark sang mã gateway có sẵn của tác giả (theo yêu
  cầu chủ dự án); mục 4.8 theo luồng tài khoản của mã đó.
- 2026-12-09: thêm tùy chọn gỡ SynthID qua raiw-gateway, chỉ bật được khi có GPU (theo yêu cầu chủ dự án).
