# Gemini web gateway (FastAPI + gemini-webapi, AGPL-3.0) - vendor tu
# giapducthang/topskill gateway/ @b958cc7, xem UPSTREAM.md.
#
# GEN-IMAGE PATCH (2026-12-09): Dockerfile multi-stage:
#   app     - image chay that (cai goi tu requirements.lock co hash, user khong root)
#   test    - FROM app + pytest/httpx, chay test luc build:  docker build --target test .
#   runtime - stage CUOI = mac dinh cua `docker build .` / compose (khong chua test)

# Ghim bản vá cụ thể (tag trôi `3.12-slim` dính cache cũ trên VPS là chạy bản lỗi):
# 3.12.15 vá CVE-2026-19445 (use-after-free trong ssl khi SNI callback đổi context)
# + CVE-2026-19553 (ssl/asyncio server_hostname), zipfile, tarfile. Nâng bản thì đổi số ở đây.
FROM python:3.12.15-slim AS app

# GEN-IMAGE PATCH (2026-12-09): PYTHONDONTWRITEBYTECODE - container chay voi rootfs
# chi-doc (compose read_only), chi /app/data va /tmp ghi duoc.
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    GEMINI_COOKIE_PATH=/app/data/cookies

# PIP_RETRIES/PIP_TIMEOUT: chỉ mục PyPI thỉnh thoảng trả danh sách RỖNG cho một
# gói - đã gãy thật ngày 06/09/2026 với curl-cffi ("from versions: none" sau một
# quãng đứng im ~27 giây). Mặc định pip bỏ cuộc khá nhanh; nới số lần thử và thời
# gian chờ để một cú chập mạng không thành một lần deploy hỏng.
ENV PIP_RETRIES=10
ENV PIP_TIMEOUT=60
ENV PIP_DISABLE_PIP_VERSION_CHECK=1
ENV PIP_ROOT_USER_ACTION=ignore

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# GEN-IMAGE PATCH (2026-12-09): cai tu lock CO HASH (--require-hashes --no-deps):
# dung tung byte da duyet, khong giai phu thuoc lai luc build.
COPY requirements.lock .
RUN pip install --no-deps --require-hashes -r requirements.lock

COPY app ./app
# GEN-IMAGE PATCH (2026-12-09): AGPL - giay phep + nguon goc di kem image.
COPY LICENSE NOTICE ./

# GEN-IMAGE PATCH (2026-12-09): chay bang user khong root (uid 10001). Chi
# /app/data (volume) thuoc user nay; ma nguon trong /app/app giu quyen root, chi doc.
RUN useradd --system --uid 10001 --user-group --home-dir /app --no-create-home \
        --shell /usr/sbin/nologin gateway \
    && mkdir -p /app/data/cookies /app/data/images /app/data/uploads \
    && chown -R gateway:gateway /app/data

USER gateway

EXPOSE 22222

HEALTHCHECK --interval=60s --timeout=10s --start-period=30s \
    CMD curl -fsS http://127.0.0.1:22222/health || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "22222"]


# ---- test: `docker build --target test .` (khong goi Google, client gia) ----
FROM app AS test

USER root
COPY requirements-dev.lock .
RUN pip install --no-deps --require-hashes -r requirements-dev.lock
COPY tests ./tests
# Chay test bang CHINH user cua runtime: bat loi ghi file ngoai /app/data va /tmp.
USER gateway
RUN python -m pytest -q -p no:cacheprovider tests


# ---- runtime: stage CUOI, mac dinh cua `docker build .` ----
FROM app AS runtime
