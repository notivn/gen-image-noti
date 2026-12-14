# Image post-processing pipeline (tham chiếu kỹ thuật)

> Dành cho: agent code `src/server/image/*`, `vendor/`.
> Mã thật: `vendor/gemini-watermark-remover/` + `vendor/watermark-worker.mjs` +
> `src/server/image/watermark.ts` + `watermark.test.ts` (xóa watermark),
> `src/server/image/exif/{exif-writer,camera-profiles,strip-metadata}.ts` (metadata). Khi sửa: đọc mã thật.

## Mục tiêu (theo yêu cầu chủ dự án)

Mọi ảnh AI tạo ra, trước khi hiện cho người dùng:

1. Xóa watermark nhìn thấy của Gemini (ngôi sao góc dưới phải).
2. Xóa toàn bộ metadata gốc (EXIF, XMP, IPTC, C2PA/JUMBF, chunk text của PNG).
3. Ghi metadata ngẫu nhiên, trông như ảnh chụp điện thoại thật, các số liệu khớp nhau.
4. Xuất `.jpg`, giữ nguyên độ phân giải, chất lượng cao nhất có thể.
5. (Tùy chọn) Chèn logo (vị trí tự do, kích thước theo ô lưới 6x6) với opacity.

## Sự thật kỹ thuật phải nói rõ (không hứa sai)

- **C2PA / Content Credentials** nằm trong metadata. Re-encode bằng sharp không kèm metadata là bỏ hết.
- **Watermark nhìn thấy của Gemini** là lớp phủ bán trong suốt với alpha map đã biết, gỡ bằng
  _reverse alpha blending_ (`original = (watermarked - a*255) / (1-a)`, logo trắng). Cần **đúng từng
  pixel** → chạy trên bytes gốc, **trước** mọi resize/nén. Đặt sau là hỏng im lặng: vẫn ra ảnh, dấu không
  mất (có test so vị trí hai lời gọi trong mã nguồn để khóa thứ tự).
- **SynthID** (watermark vô hình trong pixel, Google và OpenAI): gỡ qua diffusion regeneration
  (`gateway/raiw/` wrap remove-ai-watermarks, Apache-2.0) - chỉ dùng trên ảnh do chính dự án tạo ra. Cần
  NVIDIA CUDA GPU (>= 6 GB VRAM). Có thể ảnh hưởng chi tiết nhỏ (mặt, chữ). Mặc định tắt, bật trong Cài
  đặt xử lý ảnh. **Chỉ bật được khi có GPU**: gateway dò GPU lúc khởi động (`torch.cuda`), báo ở
  `GET /health` (`gpu.available/name/memory_mb`) và trả 503 cho mọi ảnh khi không có GPU. App dò qua
  `src/server/gateways/raiw.ts` (`probeRaiwGpu`, 3 s): trang cài đặt khóa công tắc bật khi không có GPU
  (vẫn cho tắt), server action từ chối chuyển tắt -> bật khi không có GPU. Đang bật mà mất GPU thì
  pipeline fail-open (giữ ảnh gốc).
  - **Xếp hàng**: gateway chạy 1 ảnh một lúc (khóa chỉ nhả khi luồng GPU thật sự xong, kể cả sau 504);
    worker chạy nhiều ảnh nên `synthid-removal.ts` cho mỗi tiến trình 1 lượt gọi gateway. Ngân sách của bước
    này = thời gian còn lại tới hạn reaper (`STALE_AFTER_MS` 12 phút kể từ lúc nhận ảnh) trừ 90 s, tính cả
    lúc xếp hàng; dưới 20 s thì bỏ qua. Lượt gọi hỏng/hết giờ: lượt sau chờ tới khi `/health` báo
    `busy: false` (tối đa 10 phút) để không chồng việc lên GPU.
  - Ảnh gateway trả về phải đúng magic bytes ảnh, rồi đi lại qua `toMasterPng` (kích thước thật, sRGB, không
    metadata); không giải mã được thì giữ master gốc. `GATEWAY_FAKE=1` thì bỏ qua bước này.
  - `synthid_removed = true` nghĩa là ảnh đã được vẽ lại qua gateway, không phải bằng chứng công cụ phát hiện
    không nhận ra.
  - Code SynthID (`gateway/raiw/`, `src/server/gateways/raiw.ts`, `src/server/image/synthid-removal.ts`,
    pipeline, setting, schema) được tự do chỉnh sửa. UI ghi: "Đã xử lý watermark và metadata AI". Không ghi "100% không còn
    dấu AI".
- **Chất lượng**: JPEG là nén mất dữ liệu. Không resize, q95, `chromaSubsampling: '4:4:4'`, mozjpeg,
  sRGB. Lưu master PNG không metadata; mọi lần xuất lại (logo, đổi EXIF) đi từ master.

## Gỡ watermark Gemini

### Thư viện: vendor, không cài npm

- `vendor/gemini-watermark-remover/`: bản sao **pristine** phần thư viện cần dùng của
  [GargantuaX/gemini-watermark-remover](https://github.com/GargantuaX/gemini-watermark-remover) (MIT, gói
  npm `@pilio/gemini-watermark-remover`). Lần vendor đầu: upstream commit `bef0303a` (VERSION 1.0.41): **50 file**
  (~961 KB) = `src/sdk/image-data.js` + 49 module `src/core/*.js` reachable từ nó, 0 import ngoài, không đụng DOM.
- Lý do không `pnpm add`: gói npm ~47 MB vì kèm ONNX + wasm cho xóa watermark **video**.
- 2 file không thuộc upstream: `package.json` (`{"type":"module"}` **bắt buộc**, thiếu là Node coi `.js`
  là CommonJS và vỡ import) và `UPSTREAM.md`. Giữ `LICENSE` (2 chủ thể bản quyền). Ghi vào
  `THIRD_PARTY_NOTICES.md`.
- **Không sửa tay** file nào trong thư mục này. Sync: clone upstream, chạy script resolve import tĩnh từ
  `src/sdk/image-data.js` (thử hậu tố `.js`, `.mjs`, `/index.js`) để ra tập file mới, xóa `src/` cũ, chép
  thẳng, cập nhật `UPSTREAM.md`, chạy test ground-truth. Khi port lần đầu: xem upstream có commit mới hơn
  `bef0303a` không; nâng thì phải qua test ground-truth.
- `vendor/` nằm ngoài `src/`: eslint + tsconfig loại trừ; Next không bundle; Dockerfile của **worker**
  phải `COPY vendor/` (worker nạp bằng đường dẫn filesystem).

### Lớp gọi: `vendor/watermark-worker.mjs` + `src/server/image/watermark.ts`

- `removeWatermarkFromImageDataSync({width, height, data})` là hàm **đồng bộ, nặng CPU** (đo thực tế:
  1024² ~0,3-1,2s; 2048² sạch ~3,4s; 4K sạch ~4,9s; ảnh **sạch** là ca tốn nhất vì phải dò hết ứng viên).
  → chạy trong **`worker_threads`**: sharp decode ra RGBA ở luồng chính (async, native), chỉ phần toán
  chạy trong worker.
- Worker nạp bằng `path.join(process.cwd(), "vendor", "watermark-worker.mjs")`, nạp SDK 1 lần rồi cache.
  Message vào `{id,width,height,buffer}`, ra `{id,ok,width,height,buffer,applied,skipReason,decisionTier}`.
- **Copy sang `ArrayBuffer` mới trước khi transfer**: Buffer của Node nằm trên vùng nhớ pool dùng chung,
  transfer `raw.buffer` sẽ detach cả pool và hỏng dữ liệu khác.
- **Fail-open tuyệt đối**: `removeGeminiWatermarks(buffers)` không bao giờ ném; lỗi gì (không spawn được
  worker, không decode, quá 30s/ảnh, ảnh > 40 MP) cũng trả lại **chính buffer gốc** + `reason`.
  Ảnh mất 1-5 phút và tốn hạn mức mới có; bước làm đẹp không được nuốt mất nó.
- Không thấy dấu (`applied:false`) → trả nguyên bytes gốc (không re-encode). Thư viện tự trả ảnh gốc khi
  xóa sẽ làm hỏng ảnh (`visible-residual-unsafe-damage`).
- Có dấu → encode lại **PNG** (không mất dữ liệu) rồi mới vào bước master.
- **Cổng tuần tự toàn tiến trình** (`withGate`, nối chuỗi promise, lỗi không khóa hàng đợi): worker
  pg-boss chạy nhiều job cùng lúc, không chặn thì N thread CPU tranh nhau. 1 worker thread cho 1 lô,
  `terminate()` trong `finally`.
- Chỉ chạy cho ảnh từ provider `gemini` (ảnh ChatGPT không có dấu hiển thị; quét ảnh sạch là đốt CPU).
  Công tắc trong Cài đặt xử lý ảnh, mặc định bật.
- Ghi `watermark_removed` + `watermark_tier` (`decisionTier`) / `reason` vào `generation_items`.

### Test ground-truth (`src/server/image/watermark.test.ts`)

Tự dán watermark lên nền có kết cấu bằng **alpha map nhúng sẵn của vendor**
(`src/core/embeddedAlphaMaps.js` `getEmbeddedAlphaMap(48)`) theo đúng công thức
`watermarked = a*255 + (1-a)*original`, ảnh 1024x1024, logo 48, lề phải/dưới 32 (đúng
`detectWatermarkConfig(1024,1024)`), rồi đòi khôi phục ảnh nền: đo được **max diff 3, mean 0,53**.
Thêm ca: ảnh sạch trả nguyên bytes; ảnh hỏng trả nguyên + reason; mảng kết quả cùng độ dài, cùng thứ tự.
Đây là lưới an toàn khi sync upstream.

## Metadata

Ba file **thuần** (không DOM, không Node API), đặt ở `src/server/image/exif/`:

- `strip-metadata.ts`: `detectImageFormat`, `stripImageMetadata` (JPEG/PNG). Dùng cho ảnh **tải lên**
  (xóa GPS của khách) và để **kiểm** output.
- `exif-writer.ts`: `buildExifBlock`, `writeImageExif(bytes, values)` tự viết khối APP1 `Exif\0\0` cho JPEG
  (cũng có PNG `eXIf`, WebP VP8X). Tự viết thay vì `piexifjs` để chạy trên `Uint8Array`.
- `camera-profiles.ts`: `PHONE_DEVICES`, `CAMERA_BODIES`, `CAMERA_LENSES`, `pickDeviceProfile(rng, kind)`,
  `pickExposure`, `exifValuesFor(...)`, `randomTakenAt(rng, days, sequence)`. Bốn ràng buộc có test:
  ống kính đúng ngàm, tiêu cự trong dải, khẩu độ không vượt khẩu lớn nhất, bộ phơi sáng hợp lý.
  **Chuỗi Make/Model lấy từ file thật** (`Canon` + `Canon EOS R6m2`, `NIKON CORPORATION`, `samsung` viết
  thường...): sửa cho "đẹp" là hỏng. Thêm thiết bị = nối mảng, chuỗi phải đọc từ ảnh thật của máy đó.

Quy tắc của dự án:

- Ảnh UGC/feedback trông như **ảnh điện thoại**: mặc định `kind: "phone"`; admin bật/tắt từng thiết bị
  trong Cài đặt xử lý ảnh (danh sách lấy từ `PHONE_DEVICES`, ưu tiên máy phổ biến ở VN).
- **EXIF ghi SAU khi encode JPEG** (encode là xóa metadata; ghi trước là mất mà không báo lỗi). Có test
  so vị trí trong mã nguồn.
- Thời gian chụp: `randomTakenAt` trong N ngày gần đây (mặc định 30), `sequence` = chỉ số ảnh trong lô để
  20 ảnh không trùng giây; giờ địa phương VN.
- Không GPS (mặc định). Không `ImageDescription`, `Artist`, `Copyright`, `UserComment`.
- `rng` có seed để test xác định; mỗi ảnh trong lô một seed riêng.

## Thứ tự xử lý chuẩn (không đổi thứ tự)

```
raw bytes (từ gateway, full size)
  └─ [gemini] removeGeminiWatermarks([raw])       ← bytes gốc, trước mọi resize/nén; fail-open
  └─ sharp(buf).rotate().toColorspace('srgb')
       .png({ compressionLevel: 9 })              ← không kèm metadata → mất hết metadata cũ
  => master.png   (lưu lossless, không bao giờ cho tải)
  └─ [tùy chọn, cần GPU] removeSynthId(master)   ← diffusion regeneration qua raiw-gateway; fail-open
  └─ [tùy chọn] composite logo (lưới 6x6, opacity)
  └─ .jpeg({ quality: 95, mozjpeg: true, chromaSubsampling: '4:4:4' })   ← không kèm metadata
  └─ writeImageExif(jpg, exifValuesFor(pickDeviceProfile(rng, 'phone'), ...))   ← SAU encode
  => IMG_YYYYMMDD_HHMMSS.jpg (tên theo DateTimeOriginal vừa ghi)
  └─ thumbnail webp 512px (từ master, không metadata)
  └─ verify
```

`verify` (chặn nếu sai, item `failed` với lý do nội bộ):

- `sharp(out).metadata()`: `format === 'jpeg'`, kích thước bằng master, không `xmp`, không `iptc`.
- EXIF đọc lại chỉ chứa đúng các trường ta ghi.
- Quét bytes không còn `c2pa`, `jumb`, `C2PA`, `OpenAI`, `Google`, `Gemini`, `SynthID`, `Made with`,
  `AI generated` trong vùng metadata.

## Chèn logo (vị trí tự do, kích thước theo lưới 6x6)

- Ảnh chia 6 cột x 6 hàng, `row`, `col` 0..5 (hàng trên cùng là 0). Lưới đo **kích thước** logo
  (`scale` = % chiều rộng ô, mặc định 80%; `padding` = % ô) và là đường gióng khi đặt.
- **Vị trí tự do** (từ migration 0009): `x`, `y` = tâm logo theo tỉ lệ ảnh 0..1 (`logo_presets.pos_x/pos_y`).
  Logo căn tâm tại (x, y), giữ tỉ lệ, bị đẩy vào trong nếu chạm mép (không bao giờ ra ngoài ảnh). `row/col`
  vẫn lưu = ô gần nhất (nhãn, tương thích). Preset cũ (`pos_x/pos_y` null): căn giữa trong ô (row, col), giữ
  nguyên kết quả cũ. Bắt dính khi kéo: tâm ô và đường lưới (k/12, gồm 0.5 = chính giữa), ngưỡng 1.2%.
- Opacity bằng cách nhân kênh alpha (sharp `ensureAlpha`
  rồi `composite` `blend: 'over'`). Logo lưu PNG có alpha (SVG rasterize ở kích thước đích).
- Luôn ghép trên master rồi mới xuất JPG.
- UI preview dùng chung `computeLogoRect(imageW, imageH, cfg)` trong `src/lib/logo-grid.ts` (có unit test).

## Ảnh tải lên (input)

- JPG/PNG/WebP/HEIC. HEIC: chuyển bằng sharp nếu build có libheif, không thì báo "Ảnh HEIC chưa hỗ trợ trên
  máy chủ này, hãy chọn ảnh JPG/PNG".
- 15 MB/ảnh; cạnh dài tối đa 4096 px (thu nhỏ trước khi gửi AI); `limitInputPixels`.
- Xóa metadata ảnh tải lên trước khi lưu và trước khi gửi AI.
- Gửi cho gateway với **định dạng và đuôi thật** (png/jpg/webp), không gửi HEIC.
- Ảnh đồ vật kèm mask (bút tô): `mask.png` trắng = đồ vật. Xem `ugc-compose.md`.

## Nguồn

- Repo này: `vendor/gemini-watermark-remover/UPSTREAM.md`, `src/server/image/watermark.ts`,
  `src/server/image/exif/{exif-writer,camera-profiles,strip-metadata}.ts`.
- GargantuaX/gemini-watermark-remover (MIT): https://github.com/GargantuaX/gemini-watermark-remover
- allenk/GeminiWatermarkTool (MIT, thuật toán gốc): https://github.com/allenk/GeminiWatermarkTool
- Reverse alpha blending: https://allenkuo.medium.com/removing-gemini-ai-watermarks-a-deep-dive-into-reverse-alpha-blending-bbbd83af2a3f
- OpenAI về C2PA + SynthID: https://help.openai.com/en/articles/8912793-c2pa-and-synthID-in-openai-generated-images
