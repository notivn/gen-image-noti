# Invisible watermark removal service (remove-ai-watermarks, Apache-2.0).
# Requires an NVIDIA GPU + driver with CUDA 13 support (>= 580) + nvidia-container-toolkit on the host.
# Research use only, on images this project generated. linux/amd64 only (CUDA wheels).
#
#   docker build -t gen-image-raiw:local gateway/raiw              # runtime (default, last stage)
#   docker build --target test gateway/raiw                        # pytest, no torch / GPU needed
#   docker run --gpus all -p 127.0.0.1:44454:8000 gen-image-raiw:local
#
# Stages:
#   base    - pinned Python + env + non-root user
#   test    - FROM base + fastapi/pytest/httpx only (requirements-dev.lock); runs the tests at build time
#   runtime - FROM base + requirements.lock (torch CUDA 13, diffusion stack); LAST = default target
#
# The diffusion models are downloaded on first use (or at startup with RAIW_PRELOAD=1) into
# /app/cache (mount a volume to keep them across restarts).

# Exact patch release + index digest (rule 9): a floating tag could silently change on rebuild.
FROM python:3.13.18-slim@sha256:168d3a5d10f2152f8e8d77b6843ac82c22a846cfefeef7afdf9aa630404e82a7 AS base

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_ROOT_USER_ACTION=ignore \
    PIP_RETRIES=10 \
    PIP_TIMEOUT=120 \
    HOME=/app \
    XDG_CACHE_HOME=/app/cache \
    HF_HOME=/app/cache/huggingface \
    TORCH_HOME=/app/cache/torch \
    MODELSCOPE_CACHE=/app/cache/modelscope

WORKDIR /app

RUN useradd --system --uid 10001 --user-group --home-dir /app \
        --no-create-home --shell /usr/sbin/nologin raiw \
    && mkdir -p /app/cache \
    && chown -R raiw:raiw /app/cache


# ---- test: `docker build --target test gateway/raiw` (no torch, no GPU, no model download) ----
FROM base AS test

COPY requirements-dev.lock .
RUN pip install --no-deps --require-hashes -r requirements-dev.lock
COPY server.py test_server.py ./
# run as the runtime user: catches writes outside /app/cache and /tmp
USER raiw
RUN python -m pytest -q -p no:cacheprovider test_server.py


# ---- runtime: LAST stage, the default of `docker build` / compose ----
FROM base AS runtime

# Hashed lock, no dependency resolution at build time. torch from PyPI is the CUDA 13 build for
# linux x86_64 (the wheels ship the CUDA runtime: no nvidia/cuda base image needed).
COPY requirements.lock .
RUN pip install --no-deps --require-hashes -r requirements.lock \
    && python -c "import torch, diffusers, diffsynth, cv2, fastapi, multipart; \
from remove_ai_watermarks.invisible_engine import InvisibleEngine, is_available; \
assert is_available(), 'invisible removal deps missing'; print('torch', torch.__version__, 'cuda', torch.version.cuda)"

COPY server.py .

USER raiw

EXPOSE 8000

# python:3.13-slim has no curl: probe with the stdlib
HEALTHCHECK --interval=60s --timeout=10s --start-period=300s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=5)"]

CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8000"]
