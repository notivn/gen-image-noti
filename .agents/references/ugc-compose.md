# Chế độ Ghép ảnh UGC (đồ vật + nhân vật, tuỳ chọn ảnh nền) và bút tô đồ vật

> Dành cho: agent code `src/components/studio/compose/*`, `src/components/mask-painter/*`,
> `src/server/generation/prompt-builder.ts`.

## Luồng người dùng (một màn hình kiểu phần mềm sửa ảnh, cuộn dọc trên di động; bố cục: product.md §4.1)

1. **Ảnh đồ vật**: tải lên (hoặc chụp bằng camera trên di động: `<input accept="image/*" capture="environment">`
   là một lựa chọn, không ép). Ngay sau khi tải, mở **Bút tô** toàn màn hình (di động) / dialog lớn
   (desktop) để tô vùng đồ vật. Có thể bỏ qua nhưng hiện gợi ý "Tô đồ vật giúp AI hiểu đúng".
2. **Nhân vật** (ô trong "Thành phần", bấm mở bảng chọn): chọn từ Kho nhân vật (lưới ảnh vuông nhỏ, chọn 1
   là đóng bảng; ô tìm theo tên / nhãn + chip lọc nhãn khi có từ 6 nhân vật) hoặc tải ảnh nhân vật mới (tự
   lưu vào Kho nếu bật "Lưu vào kho"). Ảnh nền (không bắt buộc) chọn cùng cách.
3. **Mô tả**: ô text "Ảnh tạo ra sẽ như thế nào" + chip gợi ý nhanh (cầm trên tay, đang dùng,
   mở hộp, selfie gương, ngoài trời...) + **Prompt mẫu** (ô trong "Thành phần", không bắt buộc, mẫu gắn sao
   lên đầu) + bảng Xuất ảnh: số lượng 1-20, tỉ lệ khung (1:1, 4:5, 9:16, 3:4), nhà cung cấp.

Nút chính "Tạo N ảnh" dính đáy màn hình trên di động (sticky, chừa safe-area).

## Bút tô (MaskPainter)

Yêu cầu: dùng tốt bằng ngón tay trên điện thoại.

- Canvas 2 lớp: ảnh gốc (dưới) + lớp tô màu bán trong suốt (trên, màu brand 50% alpha).
- Pointer Events (`pointerdown/move/up`, `setPointerCapture`), `touch-action: none` trên canvas.
  Nội suy nét (vẽ đoạn thẳng/quadratic giữa các điểm) để nét liền khi vuốt nhanh.
- Công cụ: Bút, Tẩy, cỡ bút (slider 3 mức + tùy chỉnh), Hoàn tác/Làm lại (stack tối đa 30),
  Xóa hết, Phóng to/di chuyển bằng 2 ngón (pinch-zoom + pan) mà không vẽ nhầm (2 ngón = pan/zoom,
  1 ngón = vẽ).
- Canvas làm việc theo tọa độ ảnh gốc (không theo CSS px): mask xuất ra **đúng kích thước ảnh
  gốc**, PNG đen/trắng (trắng = đồ vật).
- Kiểm tra mask rỗng → cảnh báo nhẹ, vẫn cho tiếp tục.
- Lưu nháp mask trong state của form (không mất khi đóng dialog).

## Gửi cho AI thế nào (prompt-builder)

Mỗi lượt tạo ảnh (1 ảnh = 1 cuộc trò chuyện tạm thời mới) với **1 sản phẩm** gửi kèm các ảnh:

1. `product_highlight.jpg`: ảnh đồ vật với vùng mask được **viền màu đỏ dày**, bên trong giữ
   **nguyên điểm ảnh gốc** (không phủ màu, để AI lấy đúng màu sản phẩm), phần ngoài mask làm mờ/tối
   nhẹ. Đây là ảnh giúp AI "nhìn đúng vật". (Bản cũ phủ đỏ 25% lên đồ vật, dễ làm AI lệch màu: đã bỏ.)
2. `product_crop.jpg`: crop theo bounding box của mask (+10% lề), nền giữ nguyên, để AI thấy chi
   tiết sản phẩm (logo, chữ, màu).
   (1 và 2 là JPEG q90, cạnh dài tối đa 2048 px: PNG gốc của ảnh điện thoại có thể vượt giới hạn
   10 MB/ảnh của gateway.)
3. `character.png`: ảnh nhân vật. Nhân vật trong Kho có 1-12 ảnh mẫu (bảng `character_images`, ảnh
   đầu là ảnh đại diện = `characters.asset_id`). Mỗi ảnh của lô lấy 1 ảnh mẫu theo
   `src/server/generation/character-pose.ts`: xáo trộn có seed theo `batchId`, mỗi vòng n ảnh dùng đủ n
   dáng (chia đều), tạo lại / thử lại ảnh `idx` vẫn giữ dáng cũ (khi danh sách ảnh mẫu không đổi).

4. `background.jpg` (tuỳ chọn, cả 2 chế độ): ảnh nền / bối cảnh cố định từ Kho → Ảnh nền (bảng `backgrounds`,
   1-12 góc chụp trong `background_images`; mỗi ảnh của lô lấy 1 góc như cách chọn dáng nhân vật, seed riêng
   `batchId:background`). Prompt thêm: "Image N shows the background location." và "Set the photo in the
   exact location of image N...".

Không có mask → chỉ gửi ảnh đồ vật gốc + ảnh nhân vật (+ ảnh nền).

**Tối đa 8 ảnh** mỗi lượt (`MAX_REFERENCE_IMAGES`; gateway Gemini `edit_max_images` 8, đổi bằng
`GEMINI_EDIT_MAX_IMAGES` 1-10; gateway ChatGPT nhận 16). Trước 2026-12-12 giới hạn là 3 và `product_crop` bị bỏ khi
có ảnh nền; nay 1 sản phẩm + tô + nhân vật + ảnh nền gửi đủ 4 ảnh.

Theo gateway (`/v1/images/edits`, field `image[]` theo đúng thứ tự trên):

- **ChatGPT**: gửi 3 ảnh như trên; có thể gửi thêm `mask` (PNG cùng kích thước ảnh 1). Cần kiểm trên tài
  khoản thật xem mask giúp hay làm hỏng (mask của OpenAI nghĩa là "vùng được sửa", khác nghĩa "vùng đồ
  vật"); mặc định **không** gửi mask, chỉ dựa vào ảnh highlight.
- **Gemini**: không có mask; gửi 3 ảnh (đuôi thật), gateway tự thêm "Generate an image. ".
- Tỉ lệ khung: Gemini nhận `size` WxH (gateway đổi ra câu tỉ lệ); ChatGPT không gửi `size`, prompt-builder
  thêm câu `Output aspect ratio 4:5 (portrait).`

Khung prompt (tiếng Anh cho model, ghép từ Prompt mẫu do admin soạn):

```
Image 1 shows a product; the exact product is the object outlined in red. The red outline is only a
selection marker ...; the pixels inside the outline show the product's true colors.
Image 2 is a close-up crop of the same product with its true, unedited colors. ...
Image 3 shows the person.
Create a realistic, natural smartphone photo (UGC style) of the person in image 3 {scene}.
Keep the product identical to the reference: same shape, proportions, materials, pattern, logo and text.
Color is critical: reproduce the product's exact original colors ... (PRODUCT_COLOR)
Do not add the red outline or the darkening to the output.
{admin_template_rules} {variation} {note}
Final check: the product's colors must match the reference image exactly.
```

**Giữ đúng màu sản phẩm (luôn gửi, mọi Prompt mẫu cũ và mới):** mỗi ảnh của lô là một cuộc trò chuyện
riêng, nên các ảnh chỉ đồng bộ màu với nhau khi từng ảnh chép đúng màu ảnh gốc. prompt-builder luôn thêm
`PRODUCT_IDENTITY` + `PRODUCT_COLOR` (không đổi màu, không đổi phiên bản màu, ánh sáng / cân bằng trắng /
filter của bối cảnh không được làm đổi màu sản phẩm) và câu `PRODUCT_COLOR_CHECK` ở cuối (sau Prompt mẫu,
biến thể, ghi chú; chỉ câu tỉ lệ khung của ChatGPT đứng sau). Áp dụng cả chế độ Feedback lẫn Ghép.

- `{scene}` = mô tả của người dùng (có thể tiếng Việt; giữ nguyên, model hiểu).
- `{variation}` = 1 câu biến thể lấy từ danh sách biến thể của Prompt mẫu (góc chụp, ánh sáng,
  bối cảnh, biểu cảm) để N ảnh trong một lô khác nhau. Xáo trộn, không lặp khi N <= số biến thể.
- Không bao giờ đưa vào prompt: tên tài khoản, thông tin khách hàng, đường dẫn nội bộ.

## Nhiều sản phẩm (chốt 2026-12-12)

Ghép UGC nhận 1-6 ảnh sản phẩm (`COMPOSE_PRODUCTS_MAX`), ví dụ thời trang: áo, quần, túi, giày.

- **Dữ liệu**: bảng `generation_batch_products(batch_id, position 0-5, asset_id, mask_asset_id, label)`. Sản phẩm
  `position 0` vẫn ghi vào `generation_batches.product_asset_id / product_mask_asset_id` (code cũ, quay về bản cũ).
  Đọc qua `src/server/generation/batch-products.ts`: lô không có dòng nào (tạo trước 0.1.6 hoặc trên bản cũ sau khi
  quay về) lấy 1 sản phẩm từ 2 cột cũ. Không có backfill trong migration 0013.
- **Request**: `createBatchSchema.products[] {assetId, maskAssetId, label}`; client cũ gửi `productAssetId` +
  `maskAssetId` vẫn chạy (`composeProductsOf`).
- **Bắt buộc tô**: từ 2 sản phẩm, mỗi sản phẩm phải có mask (zod + service). 1 sản phẩm: không bắt buộc như cũ.
- **Gửi AI** (từ 2 sản phẩm): mỗi sản phẩm 1 ảnh `product_item_<n>` = `focus` của `compose-refs.ts` (ảnh highlight
  cắt quanh vùng tô, lề 25%: vừa có viền đỏ chỉ đúng vật, vừa đủ chi tiết), theo thứ tự, rồi `character`,
  `background`. Mask rỗng (không nên xảy ra) → gửi ảnh gốc của sản phẩm đó, prompt ghi "no outline".
- **Prompt**: "Images 1 to N each show one product to use (N products in total)..." + mỗi ảnh "Image k is product k:
  <tên>." + "...wearing or using all N products together, each one clearly visible and recognizable." + bản số nhiều
  `PRODUCTS_IDENTITY` / `PRODUCTS_COLOR` / `PRODUCTS_COLOR_CHECK`. Tên sản phẩm là chữ người dùng (`cleanUserText`,
  tối đa 60 ký tự).
- **UI**: dải ô sản phẩm (`product-strip.tsx`) trên khung ảnh; ô đang chọn lên khung (Tô đồ vật / Đổi ảnh / Bỏ ảnh =
  bỏ sản phẩm khi còn >= 2); ô chưa tô có dấu vàng; ô "Thêm" chỉ bật khi mọi sản phẩm đã có ảnh; ô "Tên sản phẩm".
  Nháp sessionStorage lưu `products` + `activeProduct`; "Tạo lại với cài đặt này" điền đủ các sản phẩm.
- **Dọn ảnh**: `media-cleanup.ts` coi ảnh/mask trong `generation_batch_products` là đang dùng, xoá cùng lô khi purge.
- **Chưa kiểm trên tài khoản thật**: chất lượng khi gửi 5-8 ảnh cho Gemini / ChatGPT web.

## Chế độ Feedback từ 1 ảnh gốc (để đối chiếu)

- Input: 1 ảnh gốc (sản phẩm hoặc ảnh khách) + Prompt mẫu + số lượng 1-20.
- Mỗi ảnh: ảnh gốc + template + 1 biến thể. Có thể bật tô mask cho ảnh gốc (cùng component).
