// Ported from giapducthang/topskill vendor/watermark-worker.mjs@b958cc7 (project glue,
// not upstream code). Loaded by src/server/image/watermark.ts via a filesystem path.

/**
 * Worker xóa watermark Gemini (GLUE CỦA DỰ ÁN, không phải mã upstream).
 *
 * VÌ SAO PHẢI LÀ WORKER THREAD:
 * `removeWatermarkFromImageDataSync()` của thư viện vendor là hàm ĐỒNG BỘ và nặng CPU.
 * Đo thật: ảnh 1024x1024 khoảng 0,3-1s; 2816x1536 khoảng 1,8s; xấu nhất là ảnh SẠCH 4K
 * (phải dò hết mọi giả thuyết rồi mới kết luận "không có watermark") tới ~4,9 giây.
 * Chạy thẳng ở luồng chính là chặn event loop của Node đúng chừng đó: worker pg-boss
 * đang chạy nhiều job cùng lúc (gọi gateway, cập nhật tiến độ) sẽ đứng hình theo. Đẩy
 * sang worker thread thì việc nặng chạy trên luồng riêng, luồng chính vẫn chạy bình thường.
 *
 * Thư mục `vendor/` cố ý nằm NGOÀI `src/` để Next KHÔNG bundle file này; lớp gọi
 * (`src/server/image/watermark.ts`) nạp nó bằng đường dẫn filesystem lúc chạy.
 *
 * Giao thức message:
 *   vào : { id, width, height, buffer }  - buffer là ArrayBuffer RGBA 4 kênh
 *   ra  : { id, ok: true, width, height, buffer, applied, skipReason, decisionTier }
 *         { id, ok: false, error }
 */
import { parentPort } from "node:worker_threads";

if (!parentPort) {
  throw new Error("watermark-worker phải được chạy trong worker thread");
}
const port = parentPort;

/** Nạp SDK vendor MỘT LẦN rồi cache - mỗi worker xử lý cả một lô ảnh. */
let sdkPromise = null;
function loadSdk() {
  if (!sdkPromise) {
    sdkPromise = import("./gemini-watermark-remover/src/sdk/image-data.js");
  }
  return sdkPromise;
}

port.on("message", async (msg) => {
  const id = msg && msg.id;
  try {
    const { removeWatermarkFromImageDataSync } = await loadSdk();
    const { width, height, buffer } = msg;

    // Thư viện nhận object THUẦN {width, height, data} - không cần instance ImageData
    // thật (Node không có ImageData toàn cục, và ta đã kiểm chứng là không cần).
    const result = removeWatermarkFromImageDataSync({
      width,
      height,
      data: new Uint8ClampedArray(buffer),
    });

    const meta = result.meta || {};
    const out = result.imageData.data;
    // `out` có thể CHÍNH là mảng ta gửi vào (khi applied === false thư viện trả nguyên
    // đầu vào). Nếu nó chiếm trọn ArrayBuffer của mình thì transfer thẳng (zero-copy);
    // chỉ khi nó là view con mới phải cắt ra (slice = copy, nhưng trường hợp này không
    // xảy ra với đường đi hiện tại).
    const outBuffer =
      out.byteOffset === 0 && out.byteLength === out.buffer.byteLength
        ? out.buffer
        : out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);

    port.postMessage(
      {
        id,
        ok: true,
        width: result.imageData.width,
        height: result.imageData.height,
        buffer: outBuffer,
        applied: meta.applied === true,
        skipReason: meta.skipReason ?? null,
        decisionTier: meta.decisionTier ?? null,
      },
      [outBuffer],
    );
  } catch (err) {
    port.postMessage({ id, ok: false, error: String(err) });
  }
});
