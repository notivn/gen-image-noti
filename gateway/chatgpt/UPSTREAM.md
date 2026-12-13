# ChatGPT Gateway - nguon upstream vendor

Thu muc `upstream/` la ban SAO PRISTINE cua ma nguon chatgpt2api. Fork nay build
tu do lam image thay the drop-in cho image cong khai truoc day.

## Nguon goc (gen-image-noti)

Chuoi vendor: `yukkcat/chatgpt2api` -> `giapducthang/topskill` (`chatgpt-gateway/`) ->
gen-image-noti (`gateway/chatgpt/`).

| | |
|---|---|
| Repo upstream | https://github.com/yukkcat/chatgpt2api |
| Commit upstream | `9d3e6fc43187c6e2670d93c70d0a700f8b40c1a6` |
| VERSION | `3.2.2` |
| Ngay topskill vendor upstream | 2026-09-01 |
| Repo trung gian | `giapducthang/topskill` (private), commit `b958cc7` (2026-12-09) |
| Ngay vendor vao gen-image-noti | 2026-12-09 |
| Giay phep | AGPL-3.0-only (`upstream/LICENSE`, `upstream/NOTICE`; xem them `NOTICE`) |

Da chep NGUYEN tu topskill: `upstream/` (byte-for-byte, da kiem bang `diff -r`), `i18n/`,
`Dockerfile`, file nay. Khong co `.git`, `node_modules` trong `upstream/`.

### Thay doi cua gen-image-noti so voi topskill

Ngoai `upstream/` (khong bao gio sua):

| File | Thay doi |
|---|---|
| `Dockerfile` | Comment dau file ghi nguon; `GEN-IMAGE PATCH (2026-12-09)`: ghim `uv==0.13.13` (topskill cai `uv` khong ghim) |
| `.dockerignore` (moi) | Bo `.git`, `node_modules`, `dist`, `.venv`, `__pycache__`, `patches/README.md` khoi build context |
| `NOTICE` (moi) | Nguon goc + giay phep |
| `patches/README.md` (moi) | Mo ta cac patch DU KIEN (chua ap dung) |
| `deps/` (moi, 2026-12-13) | Lockfile da va loi bao mat (`uv.lock`, `web-vue/`, `image_upscale/`). Dockerfile cai goi tu day thay cho lockfile trong `upstream/`. Xem `deps/README.md` |

### Patch dang ap dung

| Patch | Muc dich | Ap o dau |
|---|---|---|
| `english-locale.patch` (2026-12-09) | Doi `OAI-Language`/`Accept-Language` zh-CN -> en-US, van tay trinh duyet `language-zh-CN` -> `en-US`, 2 cau goi y prompt anh tieng Trung -> tieng Anh. Truoc do ChatGPT dat ten cuoc chat va gui thong bao "anh da xong" bang tieng Trung. | `services/openai_backend_api.py`, `utils/pow.py`, `services/protocol/conversation.py`; Dockerfile ap TRUOC `vietnamize` |
| `image-hide-on-failure.patch` (2026-12-12) | Khi bat `image_remove_conversation_after_result`, upstream chi an cuoc chat tao anh THANH CONG: lan bi tu choi / tra loi chu / qua gio / khong ra anh, va tai khoan bi bo lai khi doi tai khoan thu lai, van nam trong lich su ChatGPT. Patch an ca cuoc chat cua moi lan thu khong ra anh (best-effort, `PATCH is_visible=false`). | `services/protocol/conversation.py` (`_generate_single_image`, ham moi `_cleanup_image_conversation_after_failure`); tao tren nen `english-locale`, Dockerfile ap ngay sau no |

Cac patch con lai van la du kien (xem `patches/README.md`). Viet hoa giao dien + chuoi loi backend lam o buoc build bang `i18n/`
(giu nguyen tu topskill).

## Nguyen tac BAT BIEN

`upstream/` PHAI luon pristine - KHONG BAO GIO sua tay tai cho. Moi thay doi cua
ta (va bao gio can dich giao dien) song o noi khac (thu muc `patches/` cho Pha 2,
tu dien i18n cho Pha 3). Giu upstream/ nguyen ven de moi lan dong bo (sync) len
commit moi cho ra diff sach, khong lan lon voi sua doi cua ta.

## Quy trinh dong bo (SYNC) khi upstream ra ban moi

1. Clone lai upstream tai commit moi can lay (vao scratchpad, khong vao repo nay).
2. Thay THANG toan bo `upstream/` bang cay ma nguon moi (loai `.git` va
   `node_modules`). KHONG merge tay - thay wholesale.
3. Cap nhat muc "Nguon goc" o tren (commit + VERSION + ngay).
4. (Pha 2) Ap lai cac patch trong `patches/` - neu upstream doi cho code lien
   quan, chinh lai patch cho khop roi ap lai.
5. (Pha 3) Mo rong tu dien i18n cho cac chuoi giao dien moi upstream them vao.
5b. Tao lai lockfile trong `deps/` tu manifest moi cua upstream (xem `deps/README.md`), vi Dockerfile
   cai goi tu `deps/` chu khong tu lockfile cua `upstream/`.
6. Build lai image:
   `docker compose -f docker-compose.gateways.yml --profile chatgpt-gateway build chatgpt-gateway`.
7. Smoke: console `GET /` 200, `GET /v1/models` 401 khi sai key, 200 khi dung key.

## Cac pha

- Pha 1 (hien tai): build pristine upstream + Viet hoa qua `i18n/` (nhu topskill).
- Pha 2: chen buoc ap `patches/*.patch` trong Dockerfile (co san anchor
  "PHASE 2/3 ANCHOR"). Chi lam sau khi kiem tren tai khoan ChatGPT that.
