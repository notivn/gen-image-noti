# patches/ - patch của gen-image-noti cho chatgpt2api

**Đang áp dụng:** `english-locale.patch` (2026-12-09): đổi ngôn ngữ gửi lên ChatGPT từ zh-CN sang en-US
(header `OAI-Language`, `Accept-Language`, vân tay trình duyệt trong `utils/pow.py`) và 2 câu gợi ý prompt ảnh
sang tiếng Anh. Lý do: ChatGPT đặt tên cuộc chat và gửi thông báo "ảnh đã xong" bằng tiếng Trung. Dockerfile áp
patch ngay sau `COPY upstream/...` và TRƯỚC bước `vietnamize`.

**Đang áp dụng:** `image-hide-on-failure.patch` (2026-12-12): khi bật cờ `image_remove_conversation_after_result`,
ẩn cả cuộc chat của lần tạo ảnh **không ra ảnh** (bị từ chối, trả lời chữ, quá giờ, tài khoản bị bỏ lại khi đổi tài
khoản thử lại). Upstream chỉ ẩn khi thành công nên những cuộc chat này còn trong lịch sử ChatGPT. Tạo trên nền
`english-locale.patch`, Dockerfile áp ngay sau nó.

Các patch trong bảng dưới vẫn là dự kiến. `upstream/` luôn pristine, mọi thay đổi mã Python của chatgpt2api
đi qua file `*.patch` ở đây, áp trong Dockerfile tại anchor `PHASE 2/3 ANCHOR (python app)` (trước các
`COPY upstream/...` mã Python), và ghi vào `../UPSTREAM.md`.

Trong lúc chờ, MVP dùng cờ có sẵn `image_remove_conversation_after_result=true` (app đặt qua
`PATCH /api/settings`, xem `.agents/references/gateway-chatgpt.md`).

## Patch dự kiến

| File (dự kiến) | Mục đích | Chỗ sửa ở upstream | Cần kiểm trước khi bật |
|---|---|---|---|
| `image-history-disabled.patch` | Thêm `history_and_training_disabled: true` vào payload của đường **ảnh** (đường chữ đã có sẵn) để cuộc trò chuyện tạo ảnh không vào lịch sử | `services/openai_backend_api.py`, các khối `conversation_mode` của đường ảnh | Còn poll và tải được ảnh không khi tắt lịch sử |

## Quy trình khi bật một patch

1. Tạo patch từ một bản sao `upstream/` trong scratchpad: sửa bản sao, `diff -u` ra file `.patch`
   (đường dẫn tương đối từ gốc `upstream/`).
2. Thêm vào Dockerfile tại anchor: `COPY patches/<tên>.patch /tmp/patches/` rồi
   `RUN git apply --verbose /tmp/patches/<tên>.patch` (stage `app` đã có `git`; build hỏng ngay nếu patch
   không khớp, không áp lệch).
3. Ghi patch vào bảng "Patch dang ap dung" trong `../UPSTREAM.md`.
4. Build lại + smoke (`/v1/models` 401/200, console 200) + thử 1 ảnh trên tài khoản thật, ghi kết
   quả vào mục "Cần kiểm trên tài khoản thật" của `.agents/references/gateway-chatgpt.md`.
