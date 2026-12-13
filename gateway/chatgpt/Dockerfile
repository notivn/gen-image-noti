# GEN-IMAGE (2026-12-09): vendor nguyen tu giapducthang/topskill chatgpt-gateway/
# @b958cc7 vao gen-image-noti gateway/chatgpt/. Thay doi so voi topskill danh dau
# "GEN-IMAGE PATCH". Build context = ./gateway/chatgpt. Xem UPSTREAM.md.
# =============================================================================
# ChatGPT Gateway - Dockerfile CUA FORK TopSkill (Pha 1)
# -----------------------------------------------------------------------------
# Build context = ./chatgpt-gateway (KHONG phai ./chatgpt-gateway/upstream).
# Moi duong COPY tro vao upstream/ - thu muc chua ban SAO PRISTINE cua
# chatgpt2api (KHONG BAO GIO sua tay). Dockerfile nay dung ra CUNG KET QUA voi
# upstream/Dockerfile, giu nguyen cau truc multi-stage (web-vue qua node,
# image-upscale qua node, app python qua uv).
#
# PHA 1 (hien tai): chi build PRISTINE upstream de chung minh ma nguon vendor
#   con nguyen ven va thay duoc image cong khai. KHONG va gi, KHONG dich gi.
# PHA 2 (sau): chen buoc `session.patch` tai anchor "PHASE 2/3 ANCHOR" ben duoi.
# PHA 3 (sau): chen buoc `vietnamize` (dich giao dien) tai cung cac anchor.
#   Xem hai moc TODO ro rang ben duoi: mot moc trong stage web-build (truoc
#   `npm run build`), mot moc trong stage app (truoc khi COPY ma python).
# =============================================================================

ARG TARGETARCH

# Base image GHIM BAN VA cu the (khac upstream/Dockerfile chi o so phien ban):
# - python 3.13.16: CVE-2026-19445 (ssl use-after-free) + CVE-2026-19553, zipfile, tarfile.
# - node 22.23.4: CVE-2026-111497 (Brotli RCE) + TLS/DNS 21/10/2026. Node CHAY THAT luc
#   runtime (stage app chep /usr/local/bin/node cho image_upscale), khong chi luc build.
# Tag troi (`3.13-slim`, `22-alpine`) dinh cache cu tren VPS la chay ban loi ma khong ai biet.

# --- PHA 3: Viet hoa GIAO DIEN console truoc khi build ----------------------
# Thay chuoi Trung -> Viet trong ma nguon web-vue/src theo tu dien (CHI chuoi hien thi
# an toan, da loai enum vuot ranh gioi). Chay o stage python RIENG (python:3.13-slim -
# cung base voi stage app nen da co san python3), roi web-build chep src da dich vao.
# KHONG `apk add python3` trong node:22-alpine nua: tag alpine troi -> het cache la phai
# tai goi tu dl-cdn.alpinelinux.org, va VPS tung loi "TLS: unspecified error" o dung buoc
# do (15/10/2026) -> build gateway hong. Stage nay khong tai goi nao tu mang.
FROM --platform=$BUILDPLATFORM python:3.13.16-slim AS web-i18n

WORKDIR /app/web-vue
COPY upstream/web-vue/src ./src
COPY i18n/vietnamize.py i18n/console-zh-vi.json /opt/i18n/
RUN python3 /opt/i18n/vietnamize.py /opt/i18n/console-zh-vi.json src


# The console output is architecture-independent, so build it once natively.
FROM --platform=$BUILDPLATFORM node:22.23.4-alpine AS web-build

WORKDIR /app/web-vue

# GEN-IMAGE PATCH (2026-12-13): cai goi tu deps/web-vue (lock da va loi bao mat, xem
# deps/README.md) thay cho lock cua upstream/web-vue. upstream/ van pristine.
COPY deps/web-vue/package.json deps/web-vue/package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY upstream/VERSION /app/VERSION
COPY upstream/CHANGELOG.md /app/CHANGELOG.md
COPY upstream/web-vue ./
# src da dich o stage web-i18n ghi de len ban goc (vietnamize chi sua noi dung, khong
# them/bot file) -> `npm run build` ra ban dist da dich, y nhu cach cu.
COPY --from=web-i18n /app/web-vue/src ./src
# GEN-IMAGE PATCH (2026-12-13): `COPY upstream/web-vue` vua ghi de manifest bang ban
# upstream; dat lai ban deps/ cho khop voi node_modules da cai.
COPY deps/web-vue/package.json deps/web-vue/package-lock.json ./
RUN npm run build


FROM node:22.23.4-bookworm-slim AS image-upscale-build

WORKDIR /app/scripts/image_upscale

# GEN-IMAGE PATCH (2026-12-13): sharp 0.35.6 tu deps/image_upscale (upstream ghim ^0.34.4,
# dinh 3 lo hong high cua libvips/sharp). Cung ban sharp voi app Next.js.
COPY deps/image_upscale/package.json deps/image_upscale/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force


FROM python:3.13.16-slim AS app

ARG TARGETARCH

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_LINK_MODE=copy \
    TZ=Asia/Shanghai \
    CHATGPT2API_BUILD_TYPE=release \
    CHATGPT2API_THREAD_TOKENS=120

WORKDIR /opt/chatgpt2api

# 安装系统依赖
# - git: Git 存储后端需要
# - libpq-dev: PostgreSQL 客户端库
# - gcc: 编译 psycopg2-binary 需要
RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    libpq-dev \
    postgresql-client \
    gcc \
    openssl \
    tzdata \
    && rm -rf /var/lib/apt/lists/*

# GEN-IMAGE PATCH (2026-12-09): ghim uv chinh xac (quy tac pin cua gen-image-noti;
# 0.13.13 phat hanh 2026-12-04, >= 3 ngay). Tu 2026-12-13 nguon goi Python la deps/uv.lock.
RUN pip install --no-cache-dir uv==0.13.13

# GEN-IMAGE PATCH (2026-12-13): uv.lock lay tu deps/ (cung pyproject.toml upstream, chi
# nang cac goi co lo hong: pillow, starlette/fastapi, python-multipart, urllib3, anyio,
# certifi, idna). Xem deps/README.md.
COPY upstream/pyproject.toml deps/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

# --- PHASE 2/3 ANCHOR (python app) ------------------------------------------
# TODO(Pha 2): ap `patches/session.patch` (phan cham vao ma python: api/services/
#   utils) TAI DAY, NGAY TRUOC cac COPY ma nguon python ben duoi.
# TODO(Pha 3): chay buoc `vietnamize` cho chuoi phia server (neu can) TAI DAY,
#   truoc khi COPY ma python.
# ----------------------------------------------------------------------------
COPY upstream/main.py ./
COPY upstream/VERSION ./
COPY upstream/api ./api
COPY upstream/contracts ./contracts
COPY upstream/services ./services
COPY upstream/utils ./utils
COPY upstream/scripts ./scripts
# GEN-IMAGE PATCH (2026-12-13): manifest image_upscale khop voi node_modules cai tu deps/.
COPY deps/image_upscale/package.json deps/image_upscale/package-lock.json ./scripts/image_upscale/

# --- GEN-IMAGE PATCH (2026-12-09): english-locale.patch ---------------------
# upstream sends OAI-Language/Accept-Language zh-CN, a zh-CN browser fingerprint and Chinese
# image-prompt hints, so ChatGPT titled chats and sent "image ready" notifications in Chinese.
# Applied BEFORE vietnamize (which would otherwise rewrite the hint strings the patch matches).
# git apply fails the build if upstream drifted; never applied loosely.
COPY patches/english-locale.patch /tmp/patches/english-locale.patch
# --- GEN-IMAGE PATCH (2026-12-12): image-hide-on-failure.patch ---------------
# upstream hides an image chat (image_remove_conversation_after_result) only when the attempt returned an image:
# refused / text-reply / timed-out attempts and the accounts a cross-account retry left behind stayed in the
# ChatGPT history. Applied after english-locale (built against it).
COPY patches/image-hide-on-failure.patch /tmp/patches/image-hide-on-failure.patch
RUN git apply --verbose /tmp/patches/english-locale.patch \
    && git apply --verbose /tmp/patches/image-hide-on-failure.patch \
    && rm -rf /tmp/patches

# --- PHA 3: Viet hoa chuoi TIENG TRUNG hien thi ra san pham sang tieng Viet ---
# Chay SAU khi copy source (can source ton tai de thay). Tu dien CHI chua chuoi
# display-only da xac minh khong bi so sanh (an toan). Nguon upstream/ trong git
# giu pristine - chi ban copy trong image bi doi, nen sync upstream van sach.
COPY i18n/vietnamize.py i18n/backend-zh-vi.json /opt/i18n/
RUN python3 /opt/i18n/vietnamize.py /opt/i18n/backend-zh-vi.json main.py api services
COPY --from=image-upscale-build /usr/local/bin/node /usr/local/bin/node
COPY --from=image-upscale-build /app/scripts/image_upscale/node_modules ./scripts/image_upscale/node_modules
COPY --from=web-build /app/web-vue/dist ./web_dist
COPY upstream/deploy/docker-entrypoint.sh /usr/local/bin/chatgpt2api-entrypoint
RUN chmod 0755 /usr/local/bin/chatgpt2api-entrypoint

WORKDIR /app

EXPOSE 80

ENTRYPOINT ["chatgpt2api-entrypoint"]
CMD ["uv", "run", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "80", "--access-log"]
