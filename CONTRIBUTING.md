# Đóng góp cho Gen Image by noti.vn

Cảm ơn bạn muốn đóng góp. Mọi người đều có thể sửa lỗi, cải thiện giao diện, tài liệu hoặc thêm tính năng.

English: issues and pull requests in English are welcome too. The UI and docs are Vietnamese-first.

## Trước khi bắt đầu

- Lỗi bảo mật: **không** mở issue công khai, xem [SECURITY.md](SECURITY.md).
- Tính năng lớn: mở issue mô tả ý tưởng trước để thống nhất hướng làm, tránh làm xong mới phải sửa nhiều.
- Đọc [AGENTS.md](AGENTS.md): quy tắc cứng của dự án (dùng cho cả người và AI coding agent). Tài liệu thiết kế
  nằm trong `.agents/specs/` và `.agents/references/`.

## Chuẩn bị máy

Cần Node.js >= 24, pnpm 11 (`corepack enable`), Docker (cho Postgres dev và gateway).

```bash
pnpm install --frozen-lockfile
cp .env.example .env            # điền các khóa dev (xem chú thích trong file)
pnpm db:up && pnpm db:migrate   # Postgres dev tại 127.0.0.1:5434
pnpm dev                        # http://localhost:3100
pnpm worker:dev                 # worker pg-boss (tạo ảnh chạy ở đây)
```

Không có tài khoản ChatGPT / Gemini vẫn phát triển được: đặt `GATEWAY_FAKE=1` để ứng dụng trả ảnh giả thay vì gọi
gateway (bộ test e2e cũng chạy như vậy).

## Quy tắc chính (tóm tắt AGENTS.md)

1. **Mobile trước**: mọi màn hình làm và kiểm ở 390x844 trước, rồi 768 và 1440. Vùng chạm >= 40px.
2. **Style noti**: không tự chế màu, không dùng lucide, mỗi trang đúng 1 nút `variant="brand"`. File UI vendored
   (xem `src/components/app/VENDORED.md`) chỉ sửa khi bắt buộc và đánh dấu `// GEN-IMAGE: lý do`.
3. **Chữ trên giao diện** nằm trong `src/lib/i18n/vi/*`, không viết cứng trong component. Không dùng gạch dài (em dash, U+2014)
   trong `src/` và `docs/`, dùng " - ".
4. **Bí mật**: token, cookie chỉ nằm trong gateway. Không log, không commit, không chụp màn hình chúng.
5. **Ranh giới import**: component không import `@/server/**`; chỉ `src/server/gateways/**` gọi gateway; chỉ
   `src/server/image/**` dùng `sharp`; chỉ `src/server/storage/**` đụng file media. ESLint kiểm các quy tắc này.
6. **Ghim phiên bản chính xác** trong `package.json` và lock của Python. Thư viện mới phải đã phát hành >= 3 ngày
   và có lý do trong commit.
7. `gateway/chatgpt/upstream/` và `vendor/gemini-watermark-remover/` giữ nguyên bản gốc, không sửa tay (đổi qua
   `patches/`, `deps/`, `i18n/`).

Quy ước code: TypeScript strict, ESM, file kebab-case, test đặt cạnh code (`*.test.ts`). Prettier: không chấm phẩy,
nháy kép. Python gateway: Python 3.13 (ChatGPT) / 3.12 (Gemini), ruff, type hints, pytest.

## Trước khi gửi pull request

```bash
pnpm lint && pnpm typecheck && pnpm test
pnpm test:e2e        # nếu đổi giao diện hoặc luồng chính
```

- Thêm test cho logic mới.
- Đổi giao diện: kiểm ở 390px và 1440px, sáng và tối, các trạng thái đang tải / trống / lỗi; đính kèm ảnh chụp
  màn hình vào PR.
- Sửa gateway Gemini: `cd gateway/gemini && docker build --target test .` phải xanh.
- Commit nhỏ, message tiếng Anh dạng conventional: `feat(studio): ...`, `fix(library): ...`, `docs: ...`.
- Không commit `.env*`, `data/`, `backups/`, token, cookie, ảnh của khách hàng.

## Giấy phép đóng góp

Dự án dùng [AGPL-3.0](LICENSE) kèm điều khoản bổ sung trong [NOTICE](NOTICE). Khi gửi pull request, bạn đồng ý
đóng góp của mình được phát hành theo cùng giấy phép đó.
