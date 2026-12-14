---
name: image-pipeline
description: Work on post-processing of generated images - Gemini visible watermark removal (vendored gemini-watermark-remover in a worker thread), optional SynthID / invisible watermark removal via the GPU raiw-gateway, metadata stripping (C2PA/EXIF/XMP), random but consistent phone EXIF (exif-writer + camera-profiles), lossless master PNG, high-quality JPG export, thumbnails, 6x6 logo grid overlay with opacity, upload sanitizing. Use for any change under src/server/image/, vendor/, src/lib/logo-grid.ts or logo preview UI.
---

# image-pipeline

## Chuẩn bị

1. Đọc `.agents/references/image-pipeline.md` (thứ tự xử lý, nguồn mã, giới hạn trung thực).
2. Mã nằm trong repo: `vendor/` (gemini-watermark-remover + `watermark-worker.mjs`),
   `src/server/image/watermark.ts`, `src/server/image/exif/{exif-writer,camera-profiles,strip-metadata}.ts`
   và test tương ứng. Khi lấy mã từ upstream công khai, ghi nguồn + commit đầu file.

## Quy tắc

- Thứ tự cố định: gỡ watermark Gemini trên bytes gốc → master PNG (không metadata, sRGB) → [tùy chọn] gỡ
  SynthID trên master → logo (tùy chọn)
  → JPG q95 mozjpeg 4:4:4 → **EXIF ghi sau encode** → thumbnail webp 512px → verify.
- Không resize ảnh kết quả. Không nén chồng: mọi bản xuất đi từ master.
- `vendor/gemini-watermark-remover/` pristine, không sửa tay; chạy trong `worker_threads`, copy sang
  `ArrayBuffer` mới trước khi transfer, fail-open tuyệt đối, cổng tuần tự toàn tiến trình, chỉ cho ảnh Gemini.
- Gỡ SynthID / watermark vô hình (tùy chọn, mặc định tắt): bước 2 trên master PNG, qua raiw-gateway
  (`gateway/raiw/`, remove-ai-watermarks Apache-2.0, diffusion). Client HTTP ở `src/server/gateways/raiw.ts`,
  điều phối ở `src/server/image/synthid-removal.ts`. Chỉ dùng trên ảnh do chính dự án tạo ra.
  - Chỉ bật được khi máy chủ có GPU NVIDIA (`/health` -> `gpu.available`); không GPU thì gateway trả 503.
  - Fail-open tuyệt đối: lỗi, hết giờ, không phải ảnh, chế độ `GATEWAY_FAKE` -> giữ master gốc.
  - Mỗi tiến trình 1 lượt gọi gateway; ngân sách thời gian tính cả lúc xếp hàng, kết thúc trước hạn reaper.
  - Ảnh gateway trả về luôn đi lại qua `toMasterPng` (kích thước thật, sRGB, không metadata).
- Không ghi "không còn dấu AI 100%" ở UI, tài liệu, commit (kể cả khi đã gỡ SynthID).
- EXIF: chỉ dùng hồ sơ có sẵn trong `camera-profiles.ts`; không tự bịa chuỗi Make/Model; giữ 4 ràng buộc.
- Hàm thuần, nhận `rng` có seed để test xác định (EXIF, chọn biến thể).
- `computeLogoRect(imageW, imageH, cfg)` ở `src/lib/logo-grid.ts` dùng chung cho UI preview và sharp.
- Chỉ `src/server/image/**` import `sharp` và nạp worker watermark. Ghi `THIRD_PARTY_NOTICES.md`.

## Kiểm (bắt buộc có test)

- Test ground-truth watermark (dán bằng alpha map của vendor, ảnh 1024², đòi max diff nhỏ, từng đo được 3).
- Test so vị trí trong mã nguồn: gỡ watermark trước encode; EXIF sau encode JPEG.
- Fixture PNG/JPG có chunk C2PA/XMP/EXIF giả. Assert: output là JPEG, kích thước bằng input, không còn
  XMP/IPTC/C2PA (quét bytes `c2pa`, `jumb`, `C2PA`, `OpenAI`, `Gemini`, `Google`), EXIF chỉ có trường ta ghi,
  20 ảnh một lô có EXIF khác nhau và không trùng giây.
- Logo: ô (0,0), (5,5), (2,3) với ảnh 1:1, 4:5, 9:16; opacity 0.3 / 1.0; logo không vượt ô.
- Đo thời gian 1 ảnh 2048px (watermark + pipeline) và ghi vào báo cáo.
