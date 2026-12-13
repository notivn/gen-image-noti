# deps/ - lockfile đã vá lỗi bảo mật cho chatgpt2api

`upstream/` luôn pristine nên không sửa được lockfile của upstream tại chỗ. Thư mục này chứa bản lockfile
(và manifest khi cần) do gen-image-noti tạo lại để nâng các gói có lỗ hổng. Dockerfile cài gói **từ đây**,
không dùng lockfile trong `upstream/`.

| File | Thay cho | Thay đổi so với upstream |
|---|---|---|
| `uv.lock` | `upstream/uv.lock` | Cùng `upstream/pyproject.toml`. Nâng pillow 13.0.0, fastapi 0.165.2 (cùng bản gateway Gemini), starlette 1.10.0, python-multipart 0.0.34, urllib3 2.8.0, anyio 4.16.0, certifi 2026.11.20, idna 3.21 (kéo theo opentelemetry-api, typing-extensions). |
| `web-vue/package.json` + `package-lock.json` | `upstream/web-vue/...` | Nâng axios, vite, markdown-it, vue, cross-spawn, follow-redirects, nanoid, brace-expansion, browserslist... trong khoảng semver cũ. Thêm `overrides`: `js-beautify > glob 14.0.9`, `editorconfig > minimatch 11.0.12` (js-beautify 1.x chỉ dùng hai gói này trong CLI, không vào bundle trình duyệt). |
| `image_upscale/package.json` + `package-lock.json` | `upstream/scripts/image_upscale/...` | `sharp` `^0.34.4` -> `0.35.6` (cùng bản app Next.js). Script `upscale.mjs` không đổi. |

Các lockfile trong `upstream/` vẫn có trong repo nên Dependabot còn báo lỗi trên chúng, nhưng chúng không được
dùng khi build image.

## Tạo lại (khi có cảnh báo mới hoặc sau khi sync upstream)

Làm trong thư mục tạm (scratchpad), rồi chép kết quả vào đây. Ngày `--exclude-newer` / `--before` lấy cách
hôm nay ít nhất 3 ngày (quy tắc `minimumReleaseAge`).

```bash
# Python: chép upstream/pyproject.toml + deps/uv.lock (hoặc upstream/uv.lock sau khi sync) vào thư mục tạm
uv lock --exclude-newer <YYYY-MM-DD>T00:00:00Z --upgrade-package <goi> ...   # uv==0.13.13

# web-vue / image_upscale: chép package.json + package-lock.json của deps/ vào thư mục tạm
npm update <goi> ... --package-lock-only --before=<YYYY-MM-DD>
npm audit --package-lock-only        # phải ra 0 lỗ hổng
```

Sau khi sync upstream: so `upstream/web-vue/package.json` và `upstream/scripts/image_upscale/package.json`
mới với bản ở đây, đưa thay đổi của upstream vào rồi mới lock lại. Kiểm: `npm ci && npm run build` cho web-vue,
chạy `upscale.mjs` với 1 ảnh, build image + smoke như `../UPSTREAM.md`.
