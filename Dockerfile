# syntax=docker/dockerfile:1.7
# Gen Image by noti.vn - one Node image, several entrypoints (architecture.md §2, update-system.md):
#   web     : node server.js          (Next.js standalone, default CMD)
#   worker  : node dist/worker.mjs    (pg-boss: image generation, post-processing, update-check, media-cleanup)
#   migrate : node dist/migrate.mjs   (runs once before web/worker)
#   cli     : node dist/cli.mjs <cmd> (unlock, reset-password, update-status, version)
#   updater : separate target `updater` (node dist/updater.mjs) - the only service that mounts docker.sock.
# The AI gateways (AGPL-3.0) have their own images: gateway/gemini/Dockerfile, gateway/chatgpt/Dockerfile.
# Build-arg APP_BUILD_VERSION (CI passes the tag v1.2.3 -> 1.2.3; default "dev") is the version SHOWN in the app,
# not the compose variable APP_VERSION (which image tag to run; written by the updater).
# Deployment config (domain, secrets...) is read from the environment at runtime, never baked into the image.
# Base images pinned by digest (same digests as Ads-Agent-Simple v0.19.0): change the tag -> change the digest.
# Adapted from Ads-Agent-Simple Dockerfile (v0.19.0): no gateway-source stage, no source-build (branch) mode, plus the
# vendored watermark remover (vendor/) and sharp (linux x64 + arm64 via the per-platform pnpm install).

# ---------------------------------------------------------------------------
FROM node:24-slim@sha256:55fb5f5a527ea2c5c4a95f963e48ef90aa38c7b346054fdc8ee9957a2b55d205 AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
# pnpm at the exact version pinned in package.json#packageManager
COPY package.json ./
RUN corepack enable && corepack install && pnpm --version

# ---------------------------------------------------------------------------
# deps: every dependency (dev included: next build + esbuild). Runs per target platform under buildx, so sharp's
# prebuilt libvips binary (@img/sharp-linux-x64 / -arm64) matches the image.
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir=/pnpm/store

# ---------------------------------------------------------------------------
# builder: next build (output standalone) + esbuild bundles scripts/{migrate,worker,cli,updater}.ts -> dist/*.mjs
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NODE_ENV=production
# NEXT_DIST_DIR must not leak from a dev shell: the runner copies .next/standalone
ENV NEXT_DIST_DIR=.next
RUN NODE_OPTIONS=--max-old-space-size=4096 pnpm build \
 && test -f .next/standalone/server.js \
 && test -f dist/migrate.mjs && test -f dist/worker.mjs && test -f dist/cli.mjs && test -f dist/updater.mjs \
 && test -z "$(find .next/standalone -maxdepth 1 -name '.env*' -print -quit)"
# The bundles must LOAD, not only exist: run each without any environment, it has to stop at its own first config
# check (a module-load error would crash-loop in production where `test -f` sees nothing).
RUN set -eu; \
    check() { out="$(env -i PATH="$PATH" node "dist/$1.mjs" ${3:-} 2>&1 || true)"; \
      if ! printf '%s' "$out" | grep -qF "$2"; then printf 'dist/%s.mjs does not load:\n%s\n' "$1" "$out" | head -c 3000; exit 1; fi; }; \
    check worker "failed to start"; \
    check migrate "failed"; \
    check updater "failed to start: HOST_PROJECT_DIR"; \
    check cli "reset-password" help

# ---------------------------------------------------------------------------
# updater: update daemon. Runs as root (needs docker.sock and writes the project's .env); hardened by the compose
# service: no published port, read-only rootfs, cap_drop ALL (+ CHOWN/DAC_OVERRIDE/FOWNER), no-new-privileges.
# Needs docker CLI + compose plugin + cosign v3 (verifies the image signatures of the release before updating).
# No pg_dump here: the backup runs inside the db container (`docker compose exec db pg_dump`).
FROM node:24-alpine@sha256:06d7adf3e0ef61a13f1d28682726366f97a15aa1888c934d3ecec86c33918b53 AS updater
LABEL org.opencontainers.image.title="Gen Image by noti.vn - updater" \
      org.opencontainers.image.vendor="noti.vn"
# UPDATER_COSIGN=0 (docker-compose.build.yml, local builds only) skips cosign (~100 MiB). Release images always have
# it; an updater without cosign refuses signed updates (fail closed).
ARG UPDATER_COSIGN=1
RUN pkgs='docker-cli docker-cli-compose' \
 && if [ "$UPDATER_COSIGN" != 0 ]; then pkgs="$pkgs cosign<4"; fi \
 && n=1 && until apk add --no-cache $pkgs; do \
      [ "$n" -lt 4 ] || exit 1; \
      echo "apk add failed ($n/4) - retrying in 15 s" >&2; n=$((n + 1)); sleep 15; \
    done \
 && if [ "$UPDATER_COSIGN" != 0 ]; then cosign version 2>&1 | grep -Eq 'GitVersion:[[:space:]]+v3\.'; fi \
 && docker compose version >/dev/null \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-v*
WORKDIR /app
COPY --from=builder /app/dist/updater.mjs ./dist/updater.mjs
ARG APP_BUILD_VERSION=dev
ENV NODE_ENV=production \
    APP_BUILD_VERSION=${APP_BUILD_VERSION}
CMD ["node", "/app/dist/updater.mjs"]

# ---------------------------------------------------------------------------
# runner (default target): build output only, runs as `node` (uid 1000). App files belong to root (the process cannot
# change its code); writable: /app/.next/cache and the media volume (/data/media, MEDIA_DIR).
FROM node:24-slim@sha256:55fb5f5a527ea2c5c4a95f963e48ef90aa38c7b346054fdc8ee9957a2b55d205 AS runner
LABEL org.opencontainers.image.title="Gen Image by noti.vn" \
      org.opencontainers.image.vendor="noti.vn"
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    KEEP_ALIVE_TIMEOUT=130000 \
    MEDIA_DIR=/data/media
# Next standalone (single project): server.js at the root of .next/standalone, traced node_modules (.pnpm layout +
# symlinks kept by COPY). sharp / pg / pg-boss are serverExternalPackages, so they are traced as real packages and
# the worker bundle (esbuild --external:sharp) resolves the same /app/node_modules.
COPY --from=builder --chown=root:root /app/.next/standalone ./
COPY --from=builder --chown=root:root /app/.next/static ./.next/static
COPY --from=builder --chown=root:root /app/public ./public
COPY --from=builder --chown=root:root /app/dist ./dist
COPY --from=builder --chown=root:root /app/drizzle ./drizzle
# Gemini watermark remover (MIT, vendored): loaded by filesystem path from process.cwd()/vendor in a worker thread
COPY --from=builder --chown=root:root /app/vendor ./vendor
# starter content installed on first run (src/server/seed/characters-seed.ts reads process.cwd()/seed)
COPY --from=builder --chown=root:root /app/seed ./seed
# sharp must load on this platform (libvips binary of the target arch), the worker bundle must find it
RUN node -e "require('sharp')" \
 && node --input-type=module -e "await import('/app/vendor/gemini-watermark-remover/src/sdk/image-data.js')" \
 && mkdir -p /app/.next/cache /data/media && chown node:node /app/.next/cache /data/media \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-v*
# last, so a version bump keeps the cache of the COPY layers above
ARG APP_BUILD_VERSION=dev
ENV APP_BUILD_VERSION=${APP_BUILD_VERSION}
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server.js"]
