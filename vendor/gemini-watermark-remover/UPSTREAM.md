# Gemini Watermark Remover - nguồn upstream vendor

Thư mục này là bản SAO PRISTINE của phần thư viện xóa watermark Gemini mà hệ thống
thật sự dùng (đường dẫn `src/sdk/image-data.js` và toàn bộ module nó kéo theo).

## Thông tin bản vendor

- Repo upstream: https://github.com/GargantuaX/gemini-watermark-remover
- Gói npm tương ứng: `@pilio/gemini-watermark-remover`
- Commit vendor: `c596ae7b03d63a32eb952bca81a18c8111e88e89` ("Release npm SDK v1.0.47 (#188)",
  commit date 2026-11-24, đủ >= 3 ngày tuổi khi vendor)
- VERSION (package.json upstream): `1.0.47`
- Giấy phép: MIT (xem `LICENSE`, giữ nguyên 2 chủ thể bản quyền: Jad + AllenK)
- Ngày vendor: 2026-12-09 (gen-image-noti)

### Lịch sử (gen-image-noti)

- Port lần đầu từ `giapducthang/topskill` @ `b958cc7`, khi đó vendor upstream `bef0303a` (1.0.41, 50 file).
- 2026-12-09: sync lên `c596ae7` (1.0.47) theo đúng quy trình bên dưới. Tập reachable từ
  `src/sdk/image-data.js` thành **55 file** (~1.04 MB, 0 bare import): thêm 5 module
  `planeAlphaEvidence.js`, `rowAlphaEvidence.js`, `templateAlignment.js`, `v2LocalGeometry.js`,
  `v2MediumEdgeRefinement.js`; 7 file đổi nội dung; không file nào bị bỏ. `LICENSE` không đổi.
  Kiểm trước khi nhận: ground-truth (dán alpha map nhúng rồi gỡ) cho 1024x1024, 2048x2048,
  896x1152 cho kết quả GIỐNG HỆT bản cũ (max diff 3, mean 0,531 / 0,754 / 0,757; tier
  `validated-match`; ảnh sạch không bị đụng); thời gian tương đương. Sau đó chạy lại toàn bộ test
  `src/server/image/**` (xanh).

## Nguyên tắc BẤT BIẾN

`vendor/gemini-watermark-remover/**` PHẢI luôn pristine - **KHÔNG sửa tay file trong
thư mục này**, kể cả một dòng comment. Mọi thứ của ta (worker, lớp gọi, test) sống ở
`vendor/watermark-worker.mjs` và `src/server/image/watermark.ts`. Giữ pristine để mỗi lần đồng
bộ lên commit mới cho ra diff sạch, không lẫn với sửa đổi của ta.

Hai file DUY NHẤT trong thư mục này KHÔNG thuộc upstream:

- `package.json` - vỏ tối thiểu để Node hiểu đây là ESM. **`"type": "module"` là BẮT
  BUỘC**: `package.json` gốc của repo dự án không khai `type`, nên `.js` mặc định bị
  Node coi là CommonJS và mọi `import` trong thư viện sẽ vỡ.
- `UPSTREAM.md` - chính file này.

## ĐÃ COPY NHỮNG GÌ

Đúng **55 file** (~1.04 MB, bản `c596ae7`; bản `bef0303a` là 50 file ~961 KB) = tập module tĩnh
reachable từ `src/sdk/image-data.js`,
giữ nguyên cấu trúc thư mục tương đối:

- `src/sdk/image-data.js` (1 file - điểm vào duy nhất ta dùng)
- `src/core/*.js` (54 file - engine, detector, alpha map nhúng sẵn, pipeline)

Tập này **không có một import ngoài nào** (0 bare specifier), không đụng DOM
(`document` / `window` / `OffscreenCanvas` / `ImageData` đều `undefined` khi chạy trong
Node vẫn hoạt động), nên chạy được thẳng trong worker thread của Node.

Cách tính lại tập file khi sync: viết script Node resolve import tĩnh (`import` /
`export ... from` / `import()`), bắt đầu từ `src/sdk/image-data.js`, thử lần lượt hậu tố
`.js`, `.mjs`, `/index.js`.

## CỐ Ý BỎ GÌ

- **Không cài gói npm `@pilio/gemini-watermark-remover`.** `unpackedSize` của gói là
  ~47 MB vì kèm model ONNX + runtime WebAssembly (onnxruntime) dành cho **xóa watermark
  VIDEO** - tính năng ta không dùng. Vendor 961 KB mã JS thuần là đủ.
- Mọi thư mục upstream KHÔNG nằm trong tập reachable: `src/assets`, `src/video`,
  `src/workers`, `src/cli`, `src/runtime`, `src/shared`, `src/extension`, `src/page`,
  `src/userscript`, `src/app.js`, `src/utils.js`, `src/video-app.js`, `dist/`,
  `examples/`, `skills/`, `bin/`, `build.js`, tài liệu upstream.

## Quy trình đồng bộ (SYNC) khi upstream ra bản mới

1. `git clone --depth 1 https://github.com/GargantuaX/gemini-watermark-remover` vào thư
   mục tạm, checkout commit muốn lấy, ghi lại `git rev-parse HEAD`.
2. Chạy lại script resolve import tĩnh từ `src/sdk/image-data.js` để có tập file mới
   (upstream hay thêm/tách module, danh sách 50 file bên trên KHÔNG cố định).
3. XÓA `src/` trong thư mục này rồi COPY THẲNG tập file mới. KHÔNG merge tay.
4. Copy lại `LICENSE`; cập nhật mục "Thông tin bản vendor" ở trên (commit + version + ngày).
5. Chạy `pnpm vitest run src/server/image/watermark.test.ts src/server/image/fake-render.test.ts`
   (gen-image-noti; topskill dùng `test/lib/watermark-remover.test.ts`) - test ground-truth ở đó
   tự dán watermark lên ảnh nền theo đúng công thức của thư viện rồi đòi khôi phục lại
   được, nên nó là lưới an toàn thật khi upstream đổi thuật toán/alpha map.

## Vì sao nằm ở `vendor/` chứ không phải `src/`

1. `eslint.config.mjs` + `tsconfig.json` loại `vendor/**` khỏi lint/typecheck (mã upstream
   không theo chuẩn của dự án, giữ pristine).
2. Worker `vendor/watermark-worker.mjs` được Node nạp bằng ĐƯỜNG DẪN FILESYSTEM lúc chạy
   (`path.join(process.cwd(), "vendor", ...)`, ghi đè được bằng env `WATERMARK_WORKER_PATH`),
   không qua webpack - nếu đặt trong `src/`
   thì Next sẽ cố bundle 961 KB này vào server chunk một cách vô ích.
