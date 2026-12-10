#!/usr/bin/env bash
# Gen Image by noti.vn - deploy script for a Linux VPS (docs/cai-dat.md). One line, pasted into the VPS terminal:
#
#   curl -fsSL https://raw.githubusercontent.com/notivn/gen-image-noti/main/install.sh | sudo bash
#
# It asks for the domain, the email and the AI gateways (questions are read from /dev/tty, so it works through the
# pipe). Everything can also be given as flags, for scripts / CI:
#   ... | sudo bash -s -- --domain anh.congty.vn --email it@congty.vn [--version X.Y.Z] [--gateways chatgpt,gemini]
#                         [--repo owner/name] [--token <gh token>] [--dir /opt/gen-image] [--yes]
#
# Release model (update-system.md): a tag vX.Y.Z on the repo builds signed images on GitHub Actions
# (ghcr.io/<repo>[-updater|-gateway-*]); this script only pulls them, the VPS never builds anything. Updates later
# come from the "Cập nhật ngay" button on /settings/updates (worker checks the repo's releases / tags, the updater
# container pulls the new tag, backs up, migrates and rolls back on failure).
# Layout follows Ads-Agent-Simple scripts/deploy-vps.sh (checks table, /dev/tty questions, swap, firewall, DNS check),
# without its on-VPS image build and branch updates.
#
# Steps: checks (root, OS, CPU, RAM, disk, network, ports 80/443) -> questions -> Docker if missing -> swap on small
# VPS -> firewall -> DNS check -> repo access (token only while the repo is private) -> release version -> files of
# that tag (docker-compose.yml, Caddyfile, deploy/backup.sh, deploy/gen-image) -> .env with random secrets (root only,
# kept on a re-run) -> registry login (private repo) -> pull + migrate + up -> prints the /setup URL and SETUP_TOKEN.
# A re-run on an installed VPS repairs the files of the INSTALLED version and keeps .env (updates go through the web
# button or `sudo gen-image update X.Y.Z`, which back up first); pass --version to change version here.
# The GitHub token is stored only in /root/.docker-gen-image (registry login) and UPDATE_GITHUB_TOKEN in .env (worker
# only). It never appears in argv of child processes, URLs or the log.
set -euo pipefail

DEFAULT_REPO="notivn/gen-image-noti"
REPO="${GEN_IMAGE_REPO:-$DEFAULT_REPO}"
DIR="${GEN_IMAGE_DIR:-/opt/gen-image}"
TOKEN="${GEN_IMAGE_TOKEN:-}"
DOMAIN="" EMAIL="" VERSION="" GATEWAYS="" ASSUME_YES=0
DOCKER_CONFIG_DIR="/root/.docker-gen-image"
LOG="/var/log/gen-image-install.log"
SWAP_FILE="/swapfile-gen-image"
MIN_DISK_FREE_GB=10

if [ -t 1 ]; then
	c_ok=$'\e[32m' c_warn=$'\e[33m' c_err=$'\e[31m' c_bold=$'\e[1m' c_off=$'\e[0m'
else
	c_ok="" c_warn="" c_err="" c_bold="" c_off=""
fi
log() { { printf '%s %s\n' "$(date '+%F %T')" "$*" >>"$LOG"; } 2>/dev/null || true; }
step() { printf '\n%s==> %s%s\n' "$c_bold" "$*" "$c_off"; log "== $*"; }
ok() { printf '   %s[ok]%s %s\n' "$c_ok" "$c_off" "$*"; log "OK $*"; }
warn() { printf '   %s[chú ý]%s %s\n' "$c_warn" "$c_off" "$*"; log "WARN $*"; }
info() { printf '   %s\n' "$*"; log "   $*"; }
die() {
	printf '\n%s[lỗi] %s%s\n' "$c_err" "$*" "$c_off" >&2
	log "FATAL $*"
	exit 1
}

usage() {
	cat <<'USAGE'
Cài Gen Image by noti.vn
  curl -fsSL https://raw.githubusercontent.com/notivn/gen-image-noti/main/install.sh | sudo bash

Không truyền tuỳ chọn thì trình cài tự hỏi. Tuỳ chọn (cho cài tự động):
  --domain anh.congty.vn      Tên miền đã trỏ về máy chủ
  --email it@congty.vn        Email nhận thông báo chứng chỉ HTTPS
  --gateways chatgpt,gemini   Gateway AI bật sẵn (mặc định cả hai; "none" = không bật)
  --version X.Y.Z             Cài đúng phiên bản (mặc định: bản mới nhất; máy đã cài: giữ bản đang chạy)
  --repo chu-so-huu/ten-repo  Repo phát hành (mặc định notivn/gen-image-noti)
  --token <token>             Token GitHub classic, chỉ khi repo riêng tư (repo + read:packages)
  --dir /opt/gen-image        Thư mục cài
  --yes                       Không hỏi gì (lỗi nếu thiếu --domain khi cài mới)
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
	--yes | -y) ASSUME_YES=1; shift ;;
	-h | --help) usage; exit 0 ;;
	*) usage; die "tuỳ chọn không rõ: $1" ;;
	esac
done

# ---------------------------------------------------------------------------
# questions: always from the keyboard (/dev/tty), also when the script comes through `curl ... | sudo bash`
tty_ok() { [ "$ASSUME_YES" -eq 0 ] && { : </dev/tty; } 2>/dev/null; }
tty_closed() { die "Đã dừng (không đọc được bàn phím). Chạy lại đúng lệnh cũ để làm tiếp."; }
ask() { # ask "Câu hỏi" "mặc định" -> REPLY
	local q=$1 def=${2:-} ans=""
	if [ -n "$def" ]; then
		read -e -r -p "   $q [$def]: " ans </dev/tty || tty_closed
		REPLY=${ans:-$def}
	else
		read -e -r -p "   $q: " ans </dev/tty || tty_closed
		REPLY=$ans
	fi
}
ask_yn() { # ask_yn "Câu hỏi" Y|N -> 0 = có; không có bàn phím = mặc định
	local q=$1 def=${2:-N} ans="" hint="[y/N]"
	[ "$def" = "Y" ] && hint="[Y/n]"
	if ! tty_ok; then [ "$def" = "Y" ]; return; fi
	read -e -r -p "   $q $hint: " ans </dev/tty || tty_closed
	ans=${ans:-$def}
	[[ "$ans" =~ ^[YyCc] ]]
}
ask_secret() { # ask_secret "Câu hỏi" -> REPLY (không hiện ký tự gõ)
	local ans=""
	read -r -s -p "   $1: " ans </dev/tty || tty_closed
	printf '\n'
	REPLY=$ans
}

valid_domain() { [[ "$1" =~ ^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$ ]]; }
valid_email() { [[ "$1" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]]; }
# "https://Anh.CongTy.vn/setup" -> "anh.congty.vn"
clean_domain() {
	local d
	d="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')"
	d="${d#http://}"
	d="${d#https://}"
	d="${d%%/*}"
	d="${d%%:*}"
	d="${d%.}"
	printf '%s' "$d"
}
env_get() { [ -f "$DIR/.env" ] && sed -n "s/^$1=//p" "$DIR/.env" | tail -n 1 || true; }
tcp_ok() { timeout 6 bash -c ": </dev/tcp/$1/$2" >/dev/null 2>&1; }
port_busy() { [ -n "$(ss -Hltn "( sport = :$1 )" 2>/dev/null || true)" ]; }
held_by_us() { docker ps --format '{{.Names}}' 2>/dev/null | grep -q '^gen-image-caddy'; }
public_ip() {
	local ip=""
	ip=$(curl -4fsS --max-time 8 https://api.ipify.org 2>/dev/null || curl -4fsS --max-time 8 https://ifconfig.me 2>/dev/null || true)
	[[ "$ip" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] && printf '%s' "$ip"
}
meminfo_mb() { awk -v k="$1:" '$1 == k {printf "%d", $2/1024}' /proc/meminfo; }

# curl with the token in a header file (never in argv / the process list)
gh_curl() {
	if [ -n "$TOKEN" ]; then
		curl -fsSL --retry 3 -H @<(printf 'Authorization: token %s\n' "$TOKEN") "$@"
	else
		curl -fsSL --retry 3 "$@"
	fi
}

# ---------------------------------------------------------------------------
[ "$(id -u)" -eq 0 ] || die "cần chạy bằng root: curl -fsSL .../install.sh | sudo bash"
[ "$(uname -s)" = "Linux" ] || die "chỉ hỗ trợ Linux"
[[ "$REPO" =~ ^[A-Za-z0-9._-]{1,100}/[A-Za-z0-9._-]{1,100}$ ]] || die "--repo phải có dạng chu-so-huu/ten-repo"
[ -z "$VERSION" ] || [[ "$VERSION" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || die "--version phải dạng X.Y.Z"
[[ "$DIR" =~ ^/[A-Za-z0-9._/-]+$ ]] || die "--dir phải là đường dẫn tuyệt đối, không có khoảng trắng"
[ -z "$TOKEN" ] || [[ "$TOKEN" =~ ^[A-Za-z0-9_]{20,255}$ ]] || die "--token không đúng dạng token GitHub"
touch "$LOG" && chmod 600 "$LOG"
exec 3>>"$LOG"
log "---- install.sh repo=$REPO dir=$DIR"

INSTALLED=0
[ -f "$DIR/.env" ] && INSTALLED=1

printf '%sGen Image by noti.vn - trình cài đặt%s\n' "$c_bold" "$c_off"
info "Nguồn: https://github.com/$REPO   Thư mục: $DIR   Nhật ký: $LOG"

# ---------------------------------------------------------------------------
step "1/9 Kiểm tra máy chủ"
os_id="$(sed -n 's/^ID=//p' /etc/os-release 2>/dev/null | tr -d '"' | head -n 1)"
os_name="$(sed -n 's/^PRETTY_NAME=//p' /etc/os-release 2>/dev/null | tr -d '"' | head -n 1)"
case "$os_id" in
ubuntu | debian) ok "Hệ điều hành: ${os_name:-$os_id}" ;;
*) warn "Hệ điều hành ${os_name:-không rõ}: chỉ thử trên Ubuntu / Debian, có thể vẫn chạy được" ;;
esac
case "$(uname -m)" in
x86_64 | aarch64 | arm64) ok "CPU: $(uname -m), $(nproc) nhân" ;;
*) die "CPU $(uname -m) không được hỗ trợ (cần amd64 hoặc arm64)" ;;
esac
mem_mb="$(meminfo_mb MemTotal)"
swap_mb="$(meminfo_mb SwapTotal)"
[ "$mem_mb" -ge 1800 ] || die "cần ít nhất 2 GB RAM (máy có ${mem_mb} MB)"
if [ "$mem_mb" -ge 3800 ]; then ok "RAM ${mem_mb} MB"; else warn "RAM ${mem_mb} MB: sẽ thêm swap (gateway ChatGPT dùng tới 2 GB khi tạo ảnh)"; fi
disk_gb=$(($(df -Pk / | awk 'NR==2 {print $4}') / 1048576))
[ "$disk_gb" -ge "$MIN_DISK_FREE_GB" ] || die "cần ít nhất ${MIN_DISK_FREE_GB} GB ổ đĩa trống (còn ${disk_gb} GB)"
ok "Ổ đĩa trống ${disk_gb} GB"
for host in api.github.com raw.githubusercontent.com ghcr.io; do
	tcp_ok "$host" 443 || die "không kết nối được $host:443 (kiểm tra Internet, DNS, tường lửa ra ngoài)"
done
ok "Kết nối GitHub và ghcr.io"
if command -v ss >/dev/null; then
	for p in 80 443; do
		if port_busy "$p" && ! held_by_us; then
			die "cổng $p đang bị chương trình khác dùng (xem: ss -ltnp | grep :$p). Gen Image cần cổng 80 và 443 để có HTTPS"
		fi
	done
	ok "Cổng 80 và 443 sẵn sàng"
fi

# ---------------------------------------------------------------------------
step "2/9 Thông tin cài đặt"
if [ "$INSTALLED" -eq 1 ]; then
	DOMAIN="$(env_get APP_DOMAIN)"
	cur="$(env_get APP_VERSION)"
	ok "Máy đã cài Gen Image v${cur:-?} cho $DOMAIN: giữ nguyên .env và dữ liệu, chỉ sửa lại file cài đặt"
	if [ -z "$VERSION" ]; then
		VERSION="$cur"
		info "Lên bản mới: bấm Cập nhật ngay ở Quản trị -> Cập nhật, hoặc: sudo gen-image update X.Y.Z"
	fi
	[ -z "$GATEWAYS" ] || warn "--gateways bị bỏ qua trên máy đã cài: dùng sudo gen-image gateway enable|disable"
else
	if [ -z "$DOMAIN" ]; then
		tty_ok || die "thiếu --domain (không có bàn phím để hỏi)"
		info "Tên miền phải trỏ (bản ghi A) về IP của máy chủ này, ví dụ anh.congty.vn"
		while :; do
			ask "Tên miền"
			DOMAIN="$(clean_domain "$REPLY")"
			valid_domain "$DOMAIN" && break
			warn "tên miền không hợp lệ, ví dụ đúng: anh.congty.vn"
		done
		while [ -z "$EMAIL" ]; do
			ask "Email nhận thông báo chứng chỉ HTTPS (Enter để bỏ qua)"
			[ -z "$REPLY" ] && break
			if valid_email "$REPLY"; then EMAIL="$REPLY"; else warn "email không hợp lệ"; fi
		done
	fi
	DOMAIN="$(clean_domain "$DOMAIN")"
	valid_domain "$DOMAIN" || die "--domain không hợp lệ (vd anh.congty.vn)"
	[ -z "$EMAIL" ] || valid_email "$EMAIL" || die "--email không hợp lệ"
	if [ -z "$GATEWAYS" ]; then
		if tty_ok; then
			GATEWAYS=""
			ask_yn "Bật gateway ChatGPT (tạo ảnh bằng tài khoản ChatGPT)?" Y && GATEWAYS="chatgpt"
			ask_yn "Bật gateway Gemini (tạo ảnh bằng tài khoản Gemini)?" Y && GATEWAYS="${GATEWAYS:+$GATEWAYS,}gemini"
			GATEWAYS="${GATEWAYS:-none}"
		else
			GATEWAYS="chatgpt,gemini"
		fi
	fi
	ok "Tên miền: $DOMAIN${EMAIL:+, email: $EMAIL}, gateway: $GATEWAYS"
fi
PROFILES="updater"
IFS=',' read -r -a gw_list <<<"${GATEWAYS:-}"
for g in "${gw_list[@]}"; do
	case "$g" in
	chatgpt | gemini) PROFILES="$PROFILES,$g-gateway" ;;
	none | "") ;;
	*) die "--gateways chỉ nhận chatgpt, gemini hoặc none" ;;
	esac
done
IMAGE="ghcr.io/$(printf '%s' "$REPO" | tr '[:upper:]' '[:lower:]')"

# ---------------------------------------------------------------------------
step "3/9 Docker"
for bin in curl openssl; do
	command -v "$bin" >/dev/null || { apt-get update -qq >&3 2>&1 && apt-get install -y -qq "$bin" >&3 2>&1; } || die "không cài được $bin"
done
if ! command -v docker >/dev/null; then
	info "Chưa có Docker, đang cài từ get.docker.com (vài phút)..."
	curl -fsSL https://get.docker.com | sh >&3 2>&1 || die "cài Docker thất bại (xem $LOG)"
fi
docker compose version >/dev/null 2>&1 || die "thiếu plugin docker compose v2 (apt-get install docker-compose-plugin)"
systemctl enable --now docker >&3 2>&1 || true
ok "$(docker --version)"

# ---------------------------------------------------------------------------
step "4/9 Bộ nhớ swap"
# small VPS: top RAM + swap up to ~4 GB so a busy ChatGPT gateway does not get OOM-killed; never below 10 GB free disk
want_mb=$((4096 - mem_mb - swap_mb))
if [ "$mem_mb" -ge 3800 ] || [ "$want_mb" -lt 512 ]; then
	ok "Không cần thêm (RAM ${mem_mb} MB, swap ${swap_mb} MB)"
elif swapon --show=NAME --noheadings 2>/dev/null | grep -qx "$SWAP_FILE"; then
	ok "Swap $SWAP_FILE đã bật"
else
	avail_mb=$(($(df -Pk / | awk 'NR==2 {print $4}') / 1024))
	size_mb=$(((want_mb + 1023) / 1024 * 1024))
	room_mb=$(((avail_mb - MIN_DISK_FREE_GB * 1024) / 1024 * 1024))
	[ "$room_mb" -lt "$size_mb" ] && size_mb=$room_mb
	if [ "$size_mb" -lt 1024 ]; then
		warn "Ổ đĩa không đủ chỗ để thêm swap: nên nâng RAM hoặc chỉ bật một gateway"
	else
		made=0
		for how in fallocate dd; do
			rm -f "$SWAP_FILE"
			if [ "$how" = fallocate ]; then
				fallocate -l "${size_mb}M" "$SWAP_FILE" >&3 2>&1 || continue
			else
				dd if=/dev/zero of="$SWAP_FILE" bs=1M count="$size_mb" >&3 2>&1 || break
			fi
			chmod 600 "$SWAP_FILE"
			if mkswap "$SWAP_FILE" >&3 2>&1 && swapon "$SWAP_FILE" >&3 2>&1; then made=1; break; fi
		done
		if [ "$made" -eq 1 ]; then
			grep -q "^$SWAP_FILE " /etc/fstab || printf '%s none swap sw 0 0\n' "$SWAP_FILE" >>/etc/fstab
			ok "Đã thêm swap ${size_mb} MB ($SWAP_FILE, giữ sau khi khởi động lại)"
		else
			rm -f "$SWAP_FILE"
			warn "Không tạo được swap (hệ thống file không hỗ trợ?): nên nâng RAM hoặc chỉ bật một gateway"
		fi
	fi
fi

# ---------------------------------------------------------------------------
step "5/9 Tường lửa và tên miền"
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q '^Status: active'; then
	ufw allow 80/tcp >&3 2>&1 && ufw allow 443/tcp >&3 2>&1 && ufw allow 443/udp >&3 2>&1
	ok "UFW: đã mở 80/tcp, 443/tcp, 443/udp"
else
	info "Nhớ mở cổng 80 và 443 ở tường lửa của nhà cung cấp VPS (security group) nếu có"
fi
PUBLIC_IP="$(public_ip || true)"
resolved="$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk '{print $1}' | sort -u | tr '\n' ' ' || true)"
if [ -z "$PUBLIC_IP" ]; then
	warn "Không xác định được IP công khai của máy chủ: bỏ qua kiểm tra DNS"
elif [[ " $resolved " == *" $PUBLIC_IP "* ]]; then
	ok "DNS: $DOMAIN -> $PUBLIC_IP (đúng IP máy chủ)"
else
	warn "DNS: $DOMAIN đang trỏ về ${resolved:-<chưa có bản ghi>}, chưa phải IP máy chủ $PUBLIC_IP"
	info "Tạo bản ghi A: $DOMAIN -> $PUBLIC_IP (Cloudflare: để mây XÁM / DNS only trong lúc cài)"
	info "Chứng chỉ HTTPS chỉ cấp được khi DNS trỏ đúng; Caddy tự thử lại sau khi bạn sửa DNS"
	ask_yn "Vẫn tiếp tục?" Y || die "Đã dừng. Sửa DNS rồi chạy lại đúng lệnh cũ."
fi

# ---------------------------------------------------------------------------
step "6/9 Repo và phiên bản"
# a public repo needs no token; a private one (before it is opened) asks for a classic token, typed hidden
if ! gh_curl -o /dev/null "https://api.github.com/repos/$REPO" 2>/dev/null; then
	[ -z "$TOKEN" ] && [ "$INSTALLED" -eq 1 ] && TOKEN="$(env_get UPDATE_GITHUB_TOKEN)"
	if [ -z "$TOKEN" ] && tty_ok; then
		warn "Repo $REPO đang riêng tư (hoặc sai tên): cần token GitHub classic có quyền repo + read:packages"
		ask_secret "Dán token (không hiện trên màn hình)"
		TOKEN="$REPLY"
		[[ "$TOKEN" =~ ^[A-Za-z0-9_]{20,255}$ ]] || die "token không đúng dạng token GitHub"
	fi
	[ -n "$TOKEN" ] || die "không đọc được repo $REPO (repo riêng tư cần --token)"
	gh_curl -o /dev/null "https://api.github.com/repos/$REPO" 2>/dev/null ||
		die "token không đọc được repo $REPO (cần quyền repo, và tài khoản phải được mời vào repo)"
	ok "Đọc được repo riêng tư $REPO bằng token"
else
	ok "Repo công khai $REPO"
fi
if [ -z "$VERSION" ]; then
	tag="$(gh_curl "https://api.github.com/repos/$REPO/releases/latest" 2>/dev/null | sed -n 's/^[[:space:]]*"tag_name":[[:space:]]*"\(v[^"]*\)".*/\1/p' | head -n 1 || true)"
	if [ -z "$tag" ]; then
		# no GitHub Release yet: highest vX.Y.Z tag (same rule as the in-app update check)
		tag="$(gh_curl "https://api.github.com/repos/$REPO/tags?per_page=100" 2>/dev/null | sed -n 's/^[[:space:]]*"name":[[:space:]]*"\(v[0-9]*\.[0-9]*\.[0-9]*\)".*/\1/p' | sort -V | tail -n 1 || true)"
	fi
	VERSION="${tag#v}"
	[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "chưa có bản phát hành nào dạng vX.Y.Z trên $REPO"
fi
ok "Cài v$VERSION"

# ---------------------------------------------------------------------------
step "7/9 Tải file cấu hình"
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
ok "File ở $DIR, lệnh quản trị: sudo gen-image help"

hex() { openssl rand -hex "$1"; }
ENV_FILE="$DIR/.env"
if [ "$INSTALLED" -eq 1 ]; then
	sed -i "s|^APP_VERSION=.*|APP_VERSION=$VERSION|" "$ENV_FILE"
	if [ -n "$TOKEN" ] && [ "$(env_get UPDATE_GITHUB_TOKEN)" != "$TOKEN" ]; then
		tmp="$(mktemp "$DIR/.env.XXXXXX")"
		grep -v '^UPDATE_GITHUB_TOKEN=' "$ENV_FILE" >"$tmp" || true
		printf 'UPDATE_GITHUB_TOKEN=%s\n' "$TOKEN" >>"$tmp"
		chmod 600 "$tmp" && mv "$tmp" "$ENV_FILE"
	fi
	ok ".env giữ nguyên (APP_VERSION=$VERSION)"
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

# ---------------------------------------------------------------------------
step "8/9 Tải image và khởi động (lần đầu vài phút)"
mkdir -p "$DOCKER_CONFIG_DIR" && chmod 700 "$DOCKER_CONFIG_DIR"
[ -f "$DOCKER_CONFIG_DIR/config.json" ] || printf '{}\n' >"$DOCKER_CONFIG_DIR/config.json"
if [ -n "$TOKEN" ]; then
	gh_user="$(gh_curl https://api.github.com/user | sed -n 's/^[[:space:]]*"login":[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)" ||
		die "token không dùng được với api.github.com/user"
	printf '%s' "$TOKEN" | docker --config "$DOCKER_CONFIG_DIR" login ghcr.io -u "$gh_user" --password-stdin >&3 2>&1 ||
		die "đăng nhập ghcr.io thất bại: token cần quyền read:packages"
	ok "Đã đăng nhập ghcr.io (thông tin lưu ở $DOCKER_CONFIG_DIR)"
fi
cd "$DIR"
export DOCKER_CONFIG="$DOCKER_CONFIG_DIR"
docker compose -p gen-image pull --quiet >&3 2>&1 ||
	die "tải image thất bại (xem $LOG). Repo công khai mà vẫn lỗi: image trên ghcr.io có thể còn riêng tư"
docker compose -p gen-image up -d --remove-orphans >&3 2>&1 || die "khởi động thất bại (xem $LOG, hoặc: sudo gen-image logs web)"
ok "Đã khởi động"

# ---------------------------------------------------------------------------
step "9/9 Kiểm tra hoạt động"
state=""
for _ in $(seq 1 60); do
	cid="$(docker compose -p gen-image ps -q web 2>/dev/null || true)"
	state="$([ -n "$cid" ] && docker inspect -f '{{.State.Health.Status}}' "$cid" 2>/dev/null || true)"
	[ "$state" = "healthy" ] && break
	sleep 5
done
[ "$state" = "healthy" ] || die "web chưa sẵn sàng sau 5 phút, xem: sudo gen-image logs web"
ok "Web đang chạy (v$VERSION)"

printf '\n%sXong.%s\n' "$c_bold" "$c_off"
if [ "$INSTALLED" -eq 1 ]; then
	printf 'Mở https://%s để đăng nhập.\n' "$DOMAIN"
else
	printf 'Mở https://%s/setup để tạo quản trị viên đầu tiên.\n' "$DOMAIN"
	printf 'Mã thiết lập (SETUP_TOKEN): %s   (in lại: sudo gen-image setup-key)\n' "$(sed -n 's/^SETUP_TOKEN=//p' "$ENV_FILE")"
fi
printf 'Cập nhật bản mới: Quản trị -> Cập nhật -> Cập nhật ngay. Lệnh quản trị: sudo gen-image help\n'
printf 'Sao lưu file %s ra nơi an toàn KHÁC máy chủ (mất file này = phải thêm lại mọi tài khoản AI).\n' "$ENV_FILE"
