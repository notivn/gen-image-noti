#!/usr/bin/env bash
# Gen Image by noti.vn - deploy script for a Linux VPS (docs/cai-dat.md). One line, pasted into the VPS terminal:
#
#   curl -fsSL https://raw.githubusercontent.com/notivn/gen-image-noti/main/install.sh | sudo bash
#
# It asks for the domain, the email and the AI gateways (questions are read from /dev/tty, so it works through the
# pipe). Everything can also be given as flags, for scripts / CI:
#   ... | sudo bash -s -- --domain anh.congty.vn --email it@congty.vn [--version X.Y.Z] [--gateways chatgpt,gemini]
#                         [--access direct|tunnel] [--tunnel-token eyJ...] [--repo owner/name] [--token <gh token>]
#                         [--dir /opt/gen-image] [--yes]
#   ... | sudo bash -s -- --uninstall      remove the install completely (asks to type XOA)
#
# Two ways to reach the web (Caddyfile header):
#   direct  A record -> the server's public IP, Caddy gets a Let's Encrypt certificate (ports 80/443 open)
#   tunnel  Cloudflare Tunnel (service cloudflared): no open port, no public IP needed (home / LAN machines);
#           Cloudflare dashboard: Public hostname <domain> -> Service HTTP, URL caddy:80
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
DOMAIN="" EMAIL="" VERSION="" GATEWAYS="" ASSUME_YES=0 UNINSTALL=0
ACCESS="${GEN_IMAGE_ACCESS:-}"
TUNNEL_TOKEN_VALUE="${GEN_IMAGE_TUNNEL_TOKEN:-}"
# tunnel mode: Caddy is published on a free local port only (never on the LAN / Internet)
#   own      = Gen Image runs its own cloudflared (profile "tunnel", token), which reaches caddy:80 on the Docker network
#   existing = the machine already runs cloudflared for other projects: add one Public hostname to that tunnel,
#              pointing at the local port (127.0.0.1, or the docker0 address when that cloudflared is a bridged container)
TUNNEL_OWN="${GEN_IMAGE_TUNNEL_OWN:-}"
TUNNEL_BIND_IP="127.0.0.1"
TUNNEL_HTTP_BIND="" TUNNEL_HTTPS_BIND="" TUNNEL_TARGET=""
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
  --access direct|tunnel      direct = trỏ IP + Let's Encrypt (mặc định); tunnel = Cloudflare Tunnel
  --tunnel-token eyJ...       Tạo tunnel riêng cho Gen Image bằng token này (khi --access tunnel)
  --existing-tunnel           Dùng Cloudflare Tunnel đang chạy sẵn trên máy (khi --access tunnel)
  --version X.Y.Z             Cài đúng phiên bản (mặc định: bản mới nhất; máy đã cài: giữ bản đang chạy)
  --repo chu-so-huu/ten-repo  Repo phát hành (mặc định notivn/gen-image-noti)
  --token <token>             Token GitHub classic, chỉ khi repo riêng tư (repo + read:packages)
  --dir /opt/gen-image        Thư mục cài
  --yes                       Không hỏi gì (lỗi nếu thiếu --domain khi cài mới)
  --uninstall                 Gỡ hẳn bản cài (container, cơ sở dữ liệu, ảnh, .env); hỏi gõ XOA để xác nhận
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
	--access) ACCESS="${2:-}"; shift 2 ;;
	--tunnel-token) TUNNEL_TOKEN_VALUE="${2:-}"; TUNNEL_OWN=1; shift 2 ;;
	--existing-tunnel) TUNNEL_OWN=0; shift ;;
	--uninstall) UNINSTALL=1; shift ;;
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
# accepts the bare token or the whole command Cloudflare shows ("... --token eyJ..." / "service install eyJ...")
# first free TCP port from $1 (local services of other projects keep theirs)
pick_port() {
	local p=$1
	while port_busy "$p"; do
		p=$((p + 1))
		[ "$p" -le $(($1 + 200)) ] || die "không tìm được cổng trống từ $1"
	done
	printf '%s' "$p"
}
# cloudflared already running for other projects: "host" (systemd / host network) | "bridge" (container) | ""
detect_cloudflared() {
	local name mode
	if command -v docker >/dev/null; then
		while read -r name; do
			[ -n "$name" ] || continue
			case "$name" in gen-image-*) continue ;; esac
			mode="$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name" 2>/dev/null || true)"
			if [ "$mode" = "host" ]; then printf 'host'; else printf 'bridge'; fi
			return 0
		done < <(docker ps --format '{{.Names}} {{.Image}}' 2>/dev/null | awk 'tolower($2) ~ /cloudflared/ {print $1}')
	fi
	if systemctl is-active --quiet cloudflared 2>/dev/null || pgrep -x cloudflared >/dev/null 2>&1; then printf 'host'; fi
	return 0
}
extract_tunnel_token() { [[ "$1" =~ (eyJ[A-Za-z0-9_=-]{40,}) ]] && printf '%s' "${BASH_REMATCH[1]}"; }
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

case "$DIR" in / | /bin | /boot | /dev | /etc | /home | /lib | /opt | /proc | /root | /run | /sbin | /srv | /sys | /tmp | /usr | /var)
	die "--dir $DIR không phải thư mục cài riêng" ;;
esac

if [ "$UNINSTALL" -eq 1 ]; then
	[ -f "$DIR/docker-compose.yml" ] || [ -f "$DIR/.env" ] || die "không thấy bản cài Gen Image ở $DIR"
	dom="$(env_get APP_DOMAIN)"
	printf '%sGỡ Gen Image ở %s%s%s
' "$c_bold" "$DIR" "${dom:+ ($dom)}" "$c_off"
	warn "Sẽ XOÁ HẲN: mọi container, cơ sở dữ liệu, ảnh đã tạo, bản sao lưu trong $DIR/backups và file .env (khoá, tài khoản AI). Không khôi phục được."
	info "Muốn giữ dữ liệu: dừng lại (Ctrl+C), chạy sudo gen-image backup rồi chép $DIR/backups và $DIR/.env ra nơi khác."
	if [ "$ASSUME_YES" -eq 0 ]; then
		{ : </dev/tty; } 2>/dev/null || die "cần bàn phím để xác nhận (hoặc thêm --yes)"
		ask "Gõ XOA để xác nhận gỡ hẳn"
		[ "$REPLY" = "XOA" ] || die "Đã huỷ, không xoá gì."
	fi
	if command -v docker >/dev/null; then
		if [ -f "$DIR/docker-compose.yml" ]; then
			(cd "$DIR" && DOCKER_CONFIG="$DOCKER_CONFIG_DIR" docker compose -p gen-image down -v --remove-orphans) >&3 2>&1 || true
		fi
		# leftovers of profiles that were turned off (compose down only sees the enabled ones)
		docker ps -aq --filter label=com.docker.compose.project=gen-image | xargs -r docker rm -f >&3 2>&1 || true
		docker volume ls -q --filter label=com.docker.compose.project=gen-image | xargs -r docker volume rm >&3 2>&1 || true
		docker network ls -q --filter label=com.docker.compose.project=gen-image | xargs -r docker network rm >&3 2>&1 || true
		ok "Đã xoá container, cơ sở dữ liệu, ảnh và mạng của Gen Image"
	fi
	rm -rf "$DIR" /usr/local/bin/gen-image "$DOCKER_CONFIG_DIR"
	ok "Đã xoá $DIR, lệnh gen-image và thông tin đăng nhập ghcr.io"
	info "Giữ lại: Docker, image đã tải (cài lại nhanh hơn; xoá: docker image prune -a), swap $SWAP_FILE."
	info "Dùng Cloudflare Tunnel: xoá tunnel / Public hostname cũ trong Cloudflare nếu không dùng nữa."
	exit 0
fi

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

# ---------------------------------------------------------------------------
step "2/9 Thông tin cài đặt"
if [ "$INSTALLED" -eq 1 ]; then
	DOMAIN="$(env_get APP_DOMAIN)"
	cur="$(env_get APP_VERSION)"
	ok "Máy đã cài Gen Image v${cur:-?} cho $DOMAIN: giữ nguyên .env và dữ liệu, chỉ sửa lại file cài đặt"
	if [ "$(env_get CADDY_CLIENT_IP)" = "tunnel" ]; then ACCESS=tunnel; else ACCESS=direct; fi
	if [ -n "$(env_get TUNNEL_TOKEN)" ]; then TUNNEL_OWN=1; else TUNNEL_OWN=0; fi
	TUNNEL_HTTP_BIND="$(env_get CADDY_HTTP_PORT_BIND)"
	TUNNEL_TARGET="$([ "$TUNNEL_OWN" = 1 ] && echo caddy:80 || echo "${TUNNEL_HTTP_BIND/127.0.0.1/localhost}")"
	info "Đổi tên miền hoặc cách truy cập: gỡ (--uninstall) rồi cài lại"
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
	if [ -z "$ACCESS" ]; then
		if tty_ok; then
			info "Cách đưa web ra Internet:"
			info "  1) Cloudflare Tunnel: không mở cổng, không cần IP tĩnh (máy ở nhà, mạng LAN cũng được)"
			info "  2) Trỏ IP về máy chủ: bản ghi A về IP công khai, tự xin chứng chỉ Let's Encrypt (cần cổng 80/443)"
			while :; do
				ask "Chọn 1 hoặc 2" "2"
				case "$REPLY" in
				1) ACCESS=tunnel; break ;;
				2) ACCESS=direct; break ;;
				*) warn "chỉ nhập 1 hoặc 2" ;;
				esac
			done
		else
			ACCESS=direct
		fi
	fi
	case "$ACCESS" in direct | tunnel) ;; *) die "--access chỉ nhận direct hoặc tunnel" ;; esac
	if [ "$ACCESS" = "tunnel" ] && [ -z "$TUNNEL_OWN" ]; then
		cf_found="$(detect_cloudflared)"
		if tty_ok; then
			[ -n "$cf_found" ] && ok "Máy đang chạy sẵn cloudflared ($([ "$cf_found" = host ] && echo "trên máy chủ" || echo "trong Docker"))"
			info "Dùng tunnel nào?"
			info "  1) Tunnel có sẵn trên máy (cloudflared chạy thẳng trên máy chủ): chỉ thêm 1 Public hostname, không cần token"
			info "  2) Tạo tunnel riêng cho Gen Image: cần token tunnel mới"
			while :; do
				# reuse is the default only for a host cloudflared: a bridged container (one per project, the usual Docker
				# layout) reaches the host through docker0, which ufw may block -> a tunnel of its own is the safe default
				ask "Chọn 1 hoặc 2" "$([ "$cf_found" = host ] && echo 1 || echo 2)"
				case "$REPLY" in
				1) TUNNEL_OWN=0; break ;;
				2) TUNNEL_OWN=1; break ;;
				*) warn "chỉ nhập 1 hoặc 2" ;;
				esac
			done
		elif [ -n "$TUNNEL_TOKEN_VALUE" ]; then
			TUNNEL_OWN=1
		else
			die "--access tunnel cần --tunnel-token hoặc --existing-tunnel"
		fi
	fi
	if [ "$ACCESS" = "tunnel" ] && [ "$TUNNEL_OWN" = "1" ]; then
		if [ -n "$TUNNEL_TOKEN_VALUE" ]; then
			TUNNEL_TOKEN_VALUE="$(extract_tunnel_token "$TUNNEL_TOKEN_VALUE" || true)"
			[ -n "$TUNNEL_TOKEN_VALUE" ] || die "--tunnel-token không đúng dạng (bắt đầu bằng eyJ)"
		else
			tty_ok || die "thiếu --tunnel-token (không có bàn phím để hỏi)"
			printf '\n   %sTạo Cloudflare Tunnel (làm trên trình duyệt):%s\n' "$c_bold" "$c_off"
			info "  1. Cloudflare -> Zero Trust -> Networks -> Tunnels -> Create a tunnel -> Cloudflared, đặt tên (vd gen-image)"
			info "  2. Ở bước cài connector chọn Docker, copy đoạn token dài sau chữ --token (bắt đầu bằng eyJ)"
			info "  3. Public hostname: $DOMAIN  ->  Service: HTTP, URL: caddy:80"
			info "Không cần mở cổng và không cần bản ghi A: Cloudflare tự tạo bản ghi DNS cho tunnel."
			info "Tên miền đang có bản ghi A / CNAME cũ trùng tên thì xoá bản ghi đó trước khi thêm Public hostname."
			while :; do
				ask_secret "Dán token tunnel, hoặc cả câu lệnh Cloudflare hiện ra (ẩn khi gõ)"
				TUNNEL_TOKEN_VALUE="$(extract_tunnel_token "$REPLY" || true)"
				REPLY=""
				[ -n "$TUNNEL_TOKEN_VALUE" ] && break
				warn "token không đúng dạng (bắt đầu bằng eyJ, rất dài): dán lại đúng phần sau --token"
			done
		fi
		ok "Đã nhận token tunnel (${#TUNNEL_TOKEN_VALUE} ký tự)"
	fi
	if [ "$ACCESS" = "tunnel" ]; then
		# a bridged cloudflared container cannot reach the host's 127.0.0.1: publish on the docker0 address instead
		# (reachable from containers on this machine, not routed from the LAN)
		if [ "$TUNNEL_OWN" = "0" ] && [ "$(detect_cloudflared)" = "bridge" ]; then
			d0="$(ip -4 -o addr show docker0 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -n 1)"
			[ -n "$d0" ] && TUNNEL_BIND_IP="$d0"
		fi
		hp="$(pick_port 18080)"
		sp="$(pick_port 18443)"
		TUNNEL_HTTP_BIND="$TUNNEL_BIND_IP:$hp"
		TUNNEL_HTTPS_BIND="$TUNNEL_BIND_IP:$sp"
		if [ "$TUNNEL_OWN" = "0" ]; then
			if [ "$TUNNEL_BIND_IP" = "127.0.0.1" ]; then TUNNEL_TARGET="localhost:$hp"; else TUNNEL_TARGET="$TUNNEL_BIND_IP:$hp"; fi
			printf '\n   %sThêm Public hostname vào tunnel đang có (làm trên trình duyệt, lúc nào cũng được):%s\n' "$c_bold" "$c_off"
			info "  Cloudflare -> Zero Trust -> Networks -> Tunnels -> tunnel đang dùng -> Public Hostname -> Add"
			info "  Subdomain + Domain: $DOMAIN  ->  Service: HTTP, URL: $TUNNEL_TARGET"
			info "Tên miền đang có bản ghi A / CNAME cũ trùng tên thì xoá bản ghi đó trước."
		else
			TUNNEL_TARGET="caddy:80"
		fi
		ok "Caddy chỉ mở trên $TUNNEL_HTTP_BIND (không ra mạng LAN / Internet)"
	fi
	ok "Tên miền: $DOMAIN${EMAIL:+, email: $EMAIL}, gateway: $GATEWAYS, truy cập: $([ "$ACCESS" = tunnel ] && echo "Cloudflare Tunnel" || echo "trỏ IP + Let's Encrypt")"
fi
if [ "$ACCESS" = "direct" ] && command -v ss >/dev/null; then
	for p in 80 443; do
		if port_busy "$p" && ! held_by_us; then
			die "cổng $p đang bị chương trình khác dùng (xem: ss -ltnp | grep :$p). Cách trỏ IP cần cổng 80 và 443; hoặc chạy lại và chọn Cloudflare Tunnel"
		fi
	done
	ok "Cổng 80 và 443 sẵn sàng"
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
[ "$ACCESS" = "tunnel" ] && [ "$TUNNEL_OWN" = "1" ] && PROFILES="$PROFILES,tunnel"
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
if [ "$ACCESS" = "tunnel" ]; then
	ok "Cloudflare Tunnel: không cần mở cổng, Caddy chỉ nghe trên $TUNNEL_HTTP_BIND"
	[ "$TUNNEL_OWN" = "0" ] || tcp_ok region1.v2.argotunnel.com 7844 || warn "Không kết nối được Cloudflare ở cổng 7844: tường lửa ra ngoài phải cho phép 7844 TCP/UDP"
	info "DNS do Cloudflare tạo khi bạn thêm Public hostname $DOMAIN cho tunnel"
elif command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q '^Status: active'; then
	ufw allow 80/tcp >&3 2>&1 && ufw allow 443/tcp >&3 2>&1 && ufw allow 443/udp >&3 2>&1
	ok "UFW: đã mở 80/tcp, 443/tcp, 443/udp"
else
	info "Nhớ mở cổng 80 và 443 ở tường lửa của nhà cung cấp VPS (security group) nếu có"
fi
[ "$ACCESS" = "tunnel" ] || {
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
}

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
if [ "$ACCESS" = "tunnel" ] && ! grep -q 'CADDY_SITE_SCHEME' "$DIR/Caddyfile"; then
	die "v$VERSION chưa hỗ trợ Cloudflare Tunnel (cần bản 0.1.1 trở lên): chạy lại với --version mới hơn hoặc chọn cách trỏ IP"
fi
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
	if [ "$ACCESS" = "tunnel" ]; then
		cat >>"$ENV_FILE" <<ENV
# Cloudflare Tunnel (Caddyfile header): plain HTTP behind cloudflared, Caddy reachable from this machine only.
# TUNNEL_TOKEN empty = the machine's existing tunnel serves APP_DOMAIN (Public hostname -> http://$TUNNEL_TARGET)
CADDY_SITE_SCHEME=http://
CADDY_CLIENT_IP=tunnel
CADDY_HTTP_PORT_BIND=$TUNNEL_HTTP_BIND
CADDY_HTTPS_PORT_BIND=$TUNNEL_HTTPS_BIND
TUNNEL_TOKEN=$TUNNEL_TOKEN_VALUE
ENV
	fi
	TUNNEL_TOKEN_VALUE=""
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
if [ "$ACCESS" = "tunnel" ] && [ "$TUNNEL_OWN" = "0" ]; then
	# the app answers on the local port exactly as cloudflared will reach it (Host = the public domain)
	code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 -H "Host: $DOMAIN" "http://$TUNNEL_HTTP_BIND/api/health" || true)"
	if [ "$code" = "200" ]; then
		ok "Caddy trả lời ở http://$TUNNEL_TARGET (đích của Public hostname)"
	else
		warn "Caddy chưa trả lời ở http://$TUNNEL_HTTP_BIND (mã $code), xem: sudo gen-image logs caddy"
	fi
elif [ "$ACCESS" = "tunnel" ]; then
	cf=""
	for _ in $(seq 1 12); do
		cid="$(docker compose -p gen-image ps -q cloudflared 2>/dev/null || true)"
		cf="$([ -n "$cid" ] && docker inspect -f '{{.State.Health.Status}}' "$cid" 2>/dev/null || true)"
		[ "$cf" = "healthy" ] && break
		sleep 5
	done
	if [ "$cf" = "healthy" ]; then
		ok "Cloudflare Tunnel đã kết nối"
	else
		warn "Cloudflare Tunnel chưa kết nối: kiểm tra token, xem: sudo gen-image logs cloudflared"
	fi
fi

printf '\n%sXong.%s\n' "$c_bold" "$c_off"
[ "$ACCESS" = "tunnel" ] && printf 'Cloudflare: Public hostname %s phải trỏ tới Service HTTP, URL %s (Zero Trust -> Networks -> Tunnels).\n' "$DOMAIN" "$TUNNEL_TARGET"
if [ "$INSTALLED" -eq 1 ]; then
	printf 'Mở https://%s để đăng nhập.\n' "$DOMAIN"
else
	printf 'Mở https://%s/setup để tạo quản trị viên đầu tiên.\n' "$DOMAIN"
	printf 'Mã thiết lập (SETUP_TOKEN): %s   (in lại: sudo gen-image setup-key)\n' "$(sed -n 's/^SETUP_TOKEN=//p' "$ENV_FILE")"
fi
printf 'Cập nhật bản mới: Quản trị -> Cập nhật -> Cập nhật ngay. Lệnh quản trị: sudo gen-image help\n'
printf 'Sao lưu file %s ra nơi an toàn KHÁC máy chủ (mất file này = phải thêm lại mọi tài khoản AI).\n' "$ENV_FILE"
