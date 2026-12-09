#!/usr/bin/env bash
# Gen Image by noti.vn - one-line installer for a Linux VPS (docs/cai-dat.md):
#   curl -fsSL https://raw.githubusercontent.com/<owner>/<repo>/main/install.sh | sudo bash -s -- \
#     --domain anh.congty.vn --email it@congty.vn --repo <owner>/<repo> [--version X.Y.Z] [--token <gh token>] \
#     [--gateways chatgpt,gemini] [--dir /opt/gen-image]
# Steps: checks (root, RAM, disk, ports 80/443) -> Docker if missing -> release version -> files of that tag
# (docker-compose.yml, Caddyfile, deploy/backup.sh, deploy/gen-image) -> .env with random secrets (root only, kept on a
# re-run) -> registry login (private repo) -> pull + migrate + up -> prints the /setup URL and the SETUP_TOKEN.
# The GitHub token is stored only in /root/.docker-gen-image (registry login) and UPDATE_GITHUB_TOKEN in .env (worker
# only). It never appears in argv of child processes, URLs or the log. Re-running the installer upgrades the files
# and keeps .env.
set -euo pipefail

DOMAIN="" EMAIL="" REPO="" VERSION="" TOKEN="" GATEWAYS="chatgpt,gemini" DIR="/opt/gen-image"
DOCKER_CONFIG_DIR="/root/.docker-gen-image"
LOG="/var/log/gen-image-install.log"

c_ok=$'\e[32m' c_warn=$'\e[33m' c_err=$'\e[31m' c_off=$'\e[0m'
[ -t 1 ] || { c_ok="" c_warn="" c_err="" c_off=""; }
step() { printf '\n==> %s\n' "$*"; }
ok() { printf '%s[ok]%s %s\n' "$c_ok" "$c_off" "$*"; }
warn() { printf '%s[chú ý]%s %s\n' "$c_warn" "$c_off" "$*"; }
die() { printf '%s[lỗi]%s %s\n' "$c_err" "$c_off" "$*" >&2; exit 1; }

usage() {
	cat <<'USAGE'
Cài Gen Image by noti.vn
  --domain anh.congty.vn      Tên miền đã trỏ về máy chủ (bắt buộc)
  --email it@congty.vn        Email nhận thông báo chứng chỉ HTTPS
  --repo chu-so-huu/ten-repo  Repo phát hành (bắt buộc)
  --version X.Y.Z             Cài đúng phiên bản (mặc định: bản mới nhất)
  --token <token>             Token GitHub classic (repo riêng tư: repo + read:packages)
  --gateways chatgpt,gemini   Gateway AI bật sẵn (mặc định cả hai; "none" = không bật)
  --dir /opt/gen-image        Thư mục cài
USAGE
}

while [ $# -gt 0 ]; do
	case "$1" in
	--domain) DOMAIN="${2:-}"; shift 2 ;;
	--email) EMAIL="${2:-}"; shift 2 ;;
	--repo) REPO="${2:-}"; shift 2 ;;
	--version) VERSION="${2#v}"; shift 2 ;;
	--token) TOKEN="${2:-}"; shift 2 ;;
	--gateways) GATEWAYS="${2:-}"; shift 2 ;;
	--dir) DIR="${2%/}"; shift 2 ;;
	-h | --help) usage; exit 0 ;;
	*) usage; die "tuỳ chọn không rõ: $1" ;;
	esac
done

# ---------------------------------------------------------------------------
# validation
[ "$(id -u)" -eq 0 ] || die "cần chạy bằng root: ... | sudo bash -s -- ..."
[ "$(uname -s)" = "Linux" ] || die "chỉ hỗ trợ Linux"
[[ "$DOMAIN" =~ ^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$ ]] ||
	die "--domain không hợp lệ (vd anh.congty.vn)"
[ -z "$EMAIL" ] || [[ "$EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || die "--email không hợp lệ"
[[ "$REPO" =~ ^[A-Za-z0-9._-]{1,100}/[A-Za-z0-9._-]{1,100}$ ]] || die "--repo phải có dạng chu-so-huu/ten-repo"
[ -z "$VERSION" ] || [[ "$VERSION" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || die "--version phải dạng X.Y.Z"
[[ "$DIR" =~ ^/[A-Za-z0-9._/-]+$ ]] || die "--dir phải là đường dẫn tuyệt đối, không có khoảng trắng"
[ -z "$TOKEN" ] || [[ "$TOKEN" =~ ^[A-Za-z0-9_]{20,255}$ ]] || die "--token không đúng dạng token GitHub"
PROFILES="updater"
IFS=',' read -r -a gw_list <<<"$GATEWAYS"
for g in "${gw_list[@]}"; do
	case "$g" in
	chatgpt | gemini) PROFILES="$PROFILES,$g-gateway" ;;
	none | "") ;;
	*) die "--gateways chỉ nhận chatgpt, gemini hoặc none" ;;
	esac
done
IMAGE="ghcr.io/$(printf '%s' "$REPO" | tr '[:upper:]' '[:lower:]')"

touch "$LOG" && chmod 600 "$LOG"
exec 3>>"$LOG"

# curl with the token in a header file (never in argv / the process list)
gh_curl() {
	if [ -n "$TOKEN" ]; then
		curl -fsSL --retry 3 -H @<(printf 'Authorization: token %s\n' "$TOKEN") "$@"
	else
		curl -fsSL --retry 3 "$@"
	fi
}

# ---------------------------------------------------------------------------
step "1/7 Kiểm tra máy chủ"
mem_mb=$(($(awk '/^MemTotal:/ {print $2}' /proc/meminfo) / 1024))
disk_gb=$(($(df -Pk / | awk 'NR==2 {print $4}') / 1048576))
[ "$mem_mb" -ge 1800 ] || die "cần ít nhất 2 GB RAM (máy có ${mem_mb} MB)"
[ "$mem_mb" -ge 3800 ] || warn "RAM ${mem_mb} MB: gateway ChatGPT dùng tới 2 GB khi tạo ảnh, nên thêm swap hoặc chỉ bật một gateway"
[ "$disk_gb" -ge 10 ] || die "cần ít nhất 10 GB ổ đĩa trống (còn ${disk_gb} GB)"
if command -v ss >/dev/null; then
	for p in 80 443; do
		if [ -n "$(ss -Hltn "sport = :$p")" ] && ! grep -q '^gen-image-caddy' <<<"$(docker ps --format '{{.Names}}' 2>/dev/null || true)"; then
			die "cổng $p đang bị chương trình khác dùng (ss -ltnp | grep :$p)"
		fi
	done
fi
ok "RAM ${mem_mb} MB, ổ đĩa trống ${disk_gb} GB"

step "2/7 Docker"
for bin in curl openssl; do
	command -v "$bin" >/dev/null || { apt-get update -qq >&3 2>&1 && apt-get install -y -qq "$bin" >&3 2>&1; } || die "không cài được $bin"
done
if ! command -v docker >/dev/null; then
	warn "chưa có Docker, đang cài từ get.docker.com (vài phút)"
	curl -fsSL https://get.docker.com | sh >&3 2>&1 || die "cài Docker thất bại (xem $LOG)"
fi
docker compose version >/dev/null 2>&1 || die "thiếu plugin docker compose v2"
systemctl enable --now docker >&3 2>&1 || true
ok "$(docker --version)"

step "3/7 Phiên bản"
if [ -z "$VERSION" ]; then
	tag="$(gh_curl "https://api.github.com/repos/$REPO/releases/latest" | sed -n 's/^[[:space:]]*"tag_name":[[:space:]]*"\(v[^"]*\)".*/\1/p' | head -n 1)" ||
		die "không đọc được bản phát hành mới nhất của $REPO (repo riêng tư cần --token)"
	VERSION="${tag#v}"
	[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "bản phát hành mới nhất có tag lạ: $tag"
fi
ok "cài v$VERSION từ $REPO"

step "4/7 Tải file cấu hình"
mkdir -p "$DIR/deploy" "$DIR/backups"
chmod 700 "$DIR" "$DIR/backups"
RAW="https://raw.githubusercontent.com/$REPO/v$VERSION"
for f in docker-compose.yml Caddyfile deploy/backup.sh deploy/gen-image; do
	gh_curl -o "$DIR/$f.new" "$RAW/$f" || die "không tải được $f của v$VERSION"
	mv "$DIR/$f.new" "$DIR/$f"
done
chmod 644 "$DIR/docker-compose.yml" "$DIR/Caddyfile" "$DIR/deploy/backup.sh"
sed "s|^DEFAULT_DIR=.*|DEFAULT_DIR=\"$DIR\"|" "$DIR/deploy/gen-image" >/usr/local/bin/gen-image
chmod 755 /usr/local/bin/gen-image
ok "file ở $DIR, lệnh gen-image ở /usr/local/bin"

step "5/7 File .env"
hex() { openssl rand -hex "$1"; }
ENV_FILE="$DIR/.env"
if [ -f "$ENV_FILE" ]; then
	warn ".env đã có: giữ nguyên các khoá cũ, chỉ cập nhật APP_VERSION"
	sed -i "s|^APP_VERSION=.*|APP_VERSION=$VERSION|" "$ENV_FILE"
else
	umask 077
	cat >"$ENV_FILE" <<ENV
# Gen Image by noti.vn - created by install.sh $(date -u +%F). Root only. Back up this file separately:
# losing ENCRYPTION_KEYS means re-adding every AI account.
APP_DOMAIN=$DOMAIN
ACME_EMAIL=$EMAIL
BETTER_AUTH_URL=https://$DOMAIN
APP_IMAGE=$IMAGE
APP_VERSION=$VERSION
UPDATE_REPO=$REPO
UPDATE_GITHUB_TOKEN=$TOKEN
HOST_PROJECT_DIR=$DIR
COMPOSE_PROFILES=$PROFILES
APP_TIMEZONE=Asia/Ho_Chi_Minh
GATEWAY_FAKE=0
POSTGRES_PASSWORD=$(hex 24)
BETTER_AUTH_SECRET=$(hex 32)
SETUP_TOKEN=$(hex 16)
ENCRYPTION_KEYS=1:$(openssl rand -base64 32)
CHATGPT_GATEWAY_AUTH_KEY=$(hex 24)
GEMINI_GATEWAY_API_KEY=$(hex 24)
GEMINI_GATEWAY_ADMIN_PASSWORD=$(hex 16)
BACKUP_KEEP_DAYS=14
BACKUP_MEDIA=1
ENV
	chmod 600 "$ENV_FILE"
	ok ".env với khoá ngẫu nhiên (chỉ root đọc được)"
fi

step "6/7 Tải image và khởi động"
mkdir -p "$DOCKER_CONFIG_DIR" && chmod 700 "$DOCKER_CONFIG_DIR"
[ -f "$DOCKER_CONFIG_DIR/config.json" ] || printf '{}\n' >"$DOCKER_CONFIG_DIR/config.json"
if [ -n "$TOKEN" ]; then
	gh_user="$(gh_curl https://api.github.com/user | sed -n 's/^[[:space:]]*"login":[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)" ||
		die "token không dùng được với api.github.com/user"
	printf '%s' "$TOKEN" | docker --config "$DOCKER_CONFIG_DIR" login ghcr.io -u "$gh_user" --password-stdin >&3 2>&1 ||
		die "đăng nhập ghcr.io thất bại: token cần quyền read:packages"
	ok "đã đăng nhập ghcr.io (thông tin lưu ở $DOCKER_CONFIG_DIR)"
fi
cd "$DIR"
export DOCKER_CONFIG="$DOCKER_CONFIG_DIR"
docker compose -p gen-image pull --quiet >&3 2>&1 || die "tải image thất bại (xem $LOG)"
docker compose -p gen-image up -d --remove-orphans >&3 2>&1 || die "khởi động thất bại (xem $LOG, hoặc: sudo gen-image logs web)"
ok "đã khởi động"

step "7/7 Kiểm tra"
for _ in $(seq 1 60); do
	cid="$(docker compose -p gen-image ps -q web 2>/dev/null || true)"
	state="$( [ -n "$cid" ] && docker inspect -f '{{.State.Health.Status}}' "$cid" 2>/dev/null || true)"
	[ "$state" = "healthy" ] && break
	sleep 5
done
[ "${state:-}" = "healthy" ] || die "web chưa sẵn sàng sau 5 phút, xem: sudo gen-image logs web"
ok "web đang chạy"

printf '\nXong. Mở https://%s/setup để tạo quản trị viên đầu tiên.\n' "$DOMAIN"
printf 'Mã thiết lập (SETUP_TOKEN): %s\n' "$(sed -n 's/^SETUP_TOKEN=//p' "$ENV_FILE")"
printf 'Sao lưu file %s ra nơi an toàn KHÁC máy chủ. Lệnh quản trị: sudo gen-image help\n' "$ENV_FILE"
