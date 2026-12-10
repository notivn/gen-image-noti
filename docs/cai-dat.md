# Cài đặt Gen Image

> **Dành cho:** Người cài máy chủ (VPS) cho công ty.
> **Bạn nhận được:** Gen Image chạy trên VPS của bạn bằng một dòng lệnh, có HTTPS tự động, sao lưu hằng ngày và nút cập nhật trên giao diện.

Mã nguồn và bản phát hành nằm ở repo công khai [notivn/gen-image-noti](https://github.com/notivn/gen-image-noti). Mỗi bản phát hành (tag `vX.Y.Z`) có sẵn image đã ký trên `ghcr.io/notivn/gen-image-noti`, máy chủ chỉ tải về, không phải tự build.

## Cần chuẩn bị

- [ ] **VPS Ubuntu hoặc Debian** (bản còn được hỗ trợ), amd64 hoặc arm64, quyền root (`sudo`).
- [ ] **Cấu hình tối thiểu:** 2 vCPU, 4 GB RAM, 20 GB ổ đĩa trống. Máy 2 GB RAM vẫn cài được: trình cài tự thêm swap. Gateway ChatGPT dùng tới 2 GB RAM khi tạo ảnh, Gemini khoảng 512 MB.
- [ ] **Một tên miền con riêng**, ví dụ `anh.congty.vn`.
- [ ] **Email quản trị** (không bắt buộc) để Let's Encrypt gửi thông báo chứng chỉ HTTPS.
- [ ] **Cổng 80 và 443** mở từ Internet vào VPS (tường lửa của nhà cung cấp VPS). Tường lửa `ufw` trên máy thì trình cài tự mở.

Docker Engine và plugin `docker compose`: chưa có thì trình cài tự cài (qua `get.docker.com`).

## Làm từng bước

### 1. Trỏ tên miền về VPS

Dùng Cloudflare Tunnel (máy ở nhà, mạng LAN, hoặc máy đã chạy nhiều dự án) thì bỏ qua bước này, xem mục [Cloudflare Tunnel](#cloudflare-tunnel).

1. Vào trang quản lý DNS của tên miền.
2. Tạo bản ghi **A**: tên `anh` (hoặc tên bạn chọn), giá trị là IP của VPS.
3. Dùng Cloudflare: để **mây xám** (DNS only) trong lúc cài, để Caddy lấy được chứng chỉ.
4. Chờ vài phút. Trình cài tự kiểm tra tên miền đã trỏ đúng IP chưa và báo nếu chưa.

### 2. Chạy lệnh cài

Đăng nhập VPS bằng SSH, dán đúng một dòng dưới, Enter:

```bash
curl -fsSL https://raw.githubusercontent.com/notivn/gen-image-noti/main/install.sh | sudo bash
```

Trình cài hỏi lần lượt:

1. **Tên miền**, ví dụ `anh.congty.vn` (dán cả `https://...` cũng được, trình cài tự cắt).
2. **Email** nhận thông báo chứng chỉ HTTPS (Enter để bỏ qua).
3. **Bật gateway ChatGPT?** và **Bật gateway Gemini?** (Enter = có).
4. **Cách đưa web ra Internet:** `1` Cloudflare Tunnel hoặc `2` trỏ IP về máy chủ (Enter = 2). Chọn 1 thì trình cài hỏi tiếp, xem mục [Cloudflare Tunnel](#cloudflare-tunnel).

Cài tự động không hỏi gì (ví dụ trong script của bạn): truyền tuỳ chọn sau `bash -s --`:

```bash
curl -fsSL https://raw.githubusercontent.com/notivn/gen-image-noti/main/install.sh | sudo bash -s -- --domain anh.congty.vn --email it@congty.vn --yes
```

| Tuỳ chọn                    | Ý nghĩa                                                                                            |
| --------------------------- | -------------------------------------------------------------------------------------------------- |
| `--domain`                  | Tên miền đã trỏ về VPS ở bước 1.                                                                   |
| `--email`                   | Email nhận thông báo chứng chỉ HTTPS (ACME).                                                       |
| `--gateways chatgpt,gemini` | Bật gateway AI nào. Mặc định bật cả hai. Ví dụ chỉ Gemini: `--gateways gemini`; không bật: `none`. |
| `--version X.Y.Z`           | Cài đúng một phiên bản. Bỏ trống = bản phát hành mới nhất.                                         |
| `--dir`                     | Thư mục cài. Mặc định `/opt/gen-image`.                                                            |
| `--access direct\|tunnel`   | `direct` = trỏ IP + Let's Encrypt (mặc định); `tunnel` = Cloudflare Tunnel.                        |
| `--existing-tunnel`         | Dùng Cloudflare Tunnel đang chạy sẵn trên máy (kèm `--access tunnel`).                             |
| `--tunnel-token eyJ...`     | Tạo tunnel riêng cho Gen Image bằng token này (kèm `--access tunnel`).                             |
| `--uninstall`               | Gỡ hẳn bản cài, xem mục [Gỡ cài đặt](#gỡ-cài-đặt).                                                 |
| `--yes`                     | Không hỏi gì; thiếu `--domain` thì dừng.                                                           |
| `--repo`, `--token`         | Chỉ dùng khi cài từ một repo khác hoặc repo riêng tư (xem bước 3).                                 |

### 3. Repo riêng tư (chỉ khi repo chưa mở công khai)

Repo đang riêng tư thì trình cài tự hỏi **token GitHub classic** (gõ ẩn, không hiện trên màn hình). Tạo token:

1. GitHub → Settings → Developer settings → Personal access tokens → **Tokens (classic)** → Generate new token.
2. Tick `repo` và `read:packages`, đặt ngày hết hạn. Nên dùng tài khoản GitHub riêng cho máy chủ, chỉ quyền đọc.
3. Lệnh cài cũng phải kèm token để tải được `install.sh`:

```bash
read -rs GH_TOKEN
curl -fsSL -H "Authorization: token $GH_TOKEN" https://raw.githubusercontent.com/notivn/gen-image-noti/main/install.sh | sudo GEN_IMAGE_TOKEN="$GH_TOKEN" bash
unset GH_TOKEN
```

Token chỉ được lưu ở hai chỗ: thông tin đăng nhập Docker trong `/root/.docker-gen-image` (để tải image) và biến `UPDATE_GITHUB_TOKEN` trong `.env` (chỉ tiến trình nền đọc, để kiểm tra bản mới). Trang web không bao giờ thấy token. Repo công khai thì không cần token.

### 4. Trình cài làm gì

1. **Kiểm tra máy:** quyền root, hệ điều hành, CPU, RAM, ổ đĩa, kết nối GitHub và ghcr.io, cổng 80/443.
2. Cài Docker nếu thiếu. Máy dưới 4 GB RAM: thêm swap (`/swapfile-gen-image`, giữ sau khi khởi động lại).
3. Mở cổng 80, 443 trên `ufw` (nếu đang bật), kiểm tra tên miền trỏ đúng IP máy chủ.
4. Tìm bản phát hành mới nhất của repo, tải `docker-compose.yml`, `Caddyfile` đúng phiên bản vào `/opt/gen-image`.
5. Viết `.env` với các khoá ngẫu nhiên: `BETTER_AUTH_SECRET`, `ENCRYPTION_KEYS`, `POSTGRES_PASSWORD`, `SETUP_TOKEN`, `CHATGPT_GATEWAY_AUTH_KEY`, `GEMINI_GATEWAY_API_KEY`, `GEMINI_GATEWAY_ADMIN_PASSWORD`. File chỉ root đọc được.
6. Cài lệnh `gen-image` vào `/usr/local/bin`.
7. Tải image, chạy cập nhật cơ sở dữ liệu (`migrate`), khởi động các dịch vụ:
   - `db` (Postgres 18), `web` (giao diện), `worker` (tạo ảnh, kiểm tra bản mới 6 giờ/lần, dọn ảnh đã xoá),
   - `caddy` (HTTPS), `backup` (sao lưu hằng ngày), `updater` (cập nhật một chạm),
   - `chatgpt-gateway`, `gemini-gateway` (theo lựa chọn ở bước 2).
8. In ra địa chỉ `https://anh.congty.vn/setup` và **mã thiết lập** (`SETUP_TOKEN`).

Chạy lại lệnh cài trên máy đã cài: trình cài giữ nguyên `.env` và dữ liệu, chỉ tải lại file cài đặt của **đúng bản đang chạy** (dùng để sửa khi lỡ xoá file). Lên bản mới thì dùng nút **Cập nhật ngay** (xem [Cập nhật](cap-nhat.md)).

### Cloudflare Tunnel

Dùng khi máy không có IP công khai, không mở được cổng 80/443, hoặc đã chạy các dự án khác qua Cloudflare Tunnel. Tên miền phải nằm trong Cloudflare. Không cần bản ghi A, không cần mở cổng; Caddy chỉ mở trên một cổng nội bộ còn trống (từ `18080`), không ra mạng LAN hay Internet. Cần bản 0.1.1 trở lên.

Chọn `1` ở câu hỏi cách truy cập, trình cài hỏi tiếp **dùng tunnel nào**:

**1) Tunnel có sẵn trên máy** (máy đã chạy `cloudflared` cho dự án khác, ví dụ cùng dạng `*.congty.vn`). Trình cài tự nhận ra `cloudflared` đang chạy và gợi ý lựa chọn này. Không cần token. Cuối cùng trình cài in đích cần trỏ, ví dụ `localhost:18080`. Thêm vào tunnel đang dùng:

1. Cloudflare → **Zero Trust** → **Networks** → **Tunnels** → chọn tunnel đang dùng → **Public Hostname** → **Add a public hostname**.
2. Subdomain + Domain: tên miền của Gen Image (ví dụ `anh.congty.vn`).
3. Service: **HTTP**, URL: đúng đích trình cài in ra (ví dụ `localhost:18080`). `cloudflared` của bạn chạy trong Docker (không dùng mạng host) thì trình cài tự chọn địa chỉ `docker0` (ví dụ `172.17.0.1:18080`).

**2) Tạo tunnel riêng cho Gen Image** (Gen Image tự chạy `cloudflared` của nó):

1. Cloudflare → **Zero Trust** → **Networks** → **Tunnels** → **Create a tunnel** → **Cloudflared**, đặt tên (ví dụ `gen-image`).
2. Ở bước cài connector chọn **Docker**, copy đoạn token dài sau chữ `--token` (bắt đầu bằng `eyJ`), dán vào trình cài (gõ ẩn; dán cả câu lệnh cũng được).
3. **Public hostname:** tên miền của Gen Image → Service **HTTP**, URL `caddy:80`.

Tên miền đã có bản ghi A hoặc CNAME cũ trùng tên thì xoá bản ghi đó trước khi thêm Public hostname. Cài tự động: `--access tunnel --existing-tunnel` hoặc `--access tunnel --tunnel-token eyJ...`.

### 5. Tạo quản trị viên đầu tiên

1. Mở `https://<tên miền>/setup` trên trình duyệt.
2. Nhập họ tên, email, mật khẩu và **Mã thiết lập (SETUP_TOKEN)** trình cài vừa in.
3. Bấm **Tạo quản trị viên**. Bạn vào thẳng trang **Tổng quan**.
4. Vào **Tài khoản**, bật **Xác thực 2 bước** (nên làm ngay với quản trị viên).

Quên mã thiết lập: `sudo gen-image setup-key`. Mã chỉ dùng được khi hệ thống chưa có người dùng nào.

### 6. Thêm tài khoản AI

Vào **Quản trị** → **Tài khoản AI**, thêm ít nhất 1 tài khoản ChatGPT hoặc Gemini. Xem [Tài khoản AI](tai-khoan-ai.md).

Bật hoặc tắt gateway sau khi cài:

```bash
sudo gen-image gateway enable gemini
sudo gen-image gateway disable chatgpt
```

Lệnh này sửa `COMPOSE_PROFILES` trong `.env` rồi khởi động lại. Tắt gateway không xoá tài khoản đã thêm trong đó.

### 7. Tường lửa

Chỉ cần mở 22 (SSH), 80 và 443. Ví dụ với `ufw`:

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

Không mở cổng của gateway (33343, 22242): chúng chỉ nghe trên `127.0.0.1` để quản trị qua SSH tunnel. Nhà cung cấp VPS có tường lửa riêng (security group) thì mở 80, 443 ở đó nữa.

## Bạn sẽ thấy

- `sudo gen-image status` liệt kê `db`, `web`, `worker`, `caddy`, `backup`, `updater` và các gateway đã bật đang chạy.
- `https://<tên miền>/api/health` trả trạng thái tốt.
- Khối **Phiên bản** cuối thanh bên ghi đúng phiên bản vừa cài.

## Lệnh sau khi cài

| Lệnh                                                     | Việc                                                                                                                   |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `sudo gen-image status`                                  | Trạng thái các dịch vụ                                                                                                 |
| `sudo gen-image logs web`                                | Xem nhật ký (thay `web` bằng `worker`, `updater`, `chatgpt-gateway`, `gemini-gateway`, `caddy`, `db`). Ctrl+C để thoát |
| `sudo gen-image version`                                 | Phiên bản đang chạy                                                                                                    |
| `sudo gen-image update-status`                           | Trạng thái kiểm tra bản mới và lần cập nhật gần nhất                                                                   |
| `sudo gen-image update X.Y.Z`                            | Cập nhật bằng tay, xem [Cập nhật](cap-nhat.md)                                                                         |
| `sudo gen-image backup` / `backups` / `restore`          | Sao lưu, xem danh sách, khôi phục, xem [Sao lưu & khôi phục](sao-luu.md)                                               |
| `sudo gen-image unlock <email>`                          | Mở khoá người dùng bị khoá đăng nhập do nhập sai nhiều lần                                                             |
| `sudo gen-image reset-password <email>`                  | In mật khẩu tạm; người dùng phải đổi ở lần đăng nhập sau, mọi phiên đăng nhập cũ bị đăng xuất                          |
| `sudo gen-image gateway enable\|disable chatgpt\|gemini` | Bật / tắt gateway AI                                                                                                   |
| `sudo gen-image config`                                  | Mở `.env` bằng `nano`, lưu xong tự khởi động lại                                                                       |
| `sudo gen-image setup-key`                               | In lại mã thiết lập (`SETUP_TOKEN`)                                                                                    |
| `sudo gen-image reinstall`                               | Tải lại file cài đặt của đúng bản đang chạy, giữ `.env` và dữ liệu                                                     |
| `sudo gen-image uninstall`                               | Gỡ hẳn, xem mục [Gỡ cài đặt](#gỡ-cài-đặt)                                                                              |

## Cài bằng tay (khi không dùng được trình cài)

1. Cài Docker Engine và plugin compose theo hướng dẫn của Docker.
2. Tạo thư mục và tải file cấu hình đúng phiên bản (thêm `-H "Authorization: token $GH_TOKEN"` nếu repo riêng tư):

```bash
sudo mkdir -p /opt/gen-image && cd /opt/gen-image
V=0.1.0
R=notivn/gen-image-noti
sudo curl -fsSLO https://raw.githubusercontent.com/$R/v$V/docker-compose.yml
sudo curl -fsSLO https://raw.githubusercontent.com/$R/v$V/Caddyfile
sudo curl -fsSL -o .env https://raw.githubusercontent.com/$R/v$V/.env.example
sudo chmod 600 .env
```

3. Sửa `.env` (`sudo nano .env`). Tối thiểu:
   - `APP_DOMAIN=anh.congty.vn`, `ACME_EMAIL=it@congty.vn`, `BETTER_AUTH_URL=https://anh.congty.vn`
   - `BETTER_AUTH_SECRET`, `ENCRYPTION_KEYS`, `POSTGRES_PASSWORD`, `SETUP_TOKEN`, `CHATGPT_GATEWAY_AUTH_KEY`, `GEMINI_GATEWAY_API_KEY`, `GEMINI_GATEWAY_ADMIN_PASSWORD`: mỗi biến một chuỗi ngẫu nhiên riêng, tạo bằng `openssl rand -base64 32`.
   - `GATEWAY_FAKE=0`, `COMPOSE_PROFILES=chatgpt-gateway,gemini-gateway,updater`
   - `APP_VERSION=0.1.0`, `APP_IMAGE=ghcr.io/notivn/gen-image-noti`, `UPDATE_REPO=notivn/gen-image-noti`, `HOST_PROJECT_DIR=/opt/gen-image`
4. Repo riêng tư: đăng nhập registry rồi mới tải image: `echo "$GH_TOKEN" | sudo docker login ghcr.io -u <tên GitHub> --password-stdin`.
5. Chạy:

```bash
cd /opt/gen-image
sudo docker compose pull && sudo docker compose up -d
```

6. Tạo quản trị viên như bước 5. Cài bằng tay thì không có lệnh `gen-image`; dùng `docker compose` trực tiếp trong `/opt/gen-image`.

## Gỡ cài đặt

Dùng khi cài sai (ví dụ nhầm tên miền) và muốn cài lại từ đầu, hoặc thôi dùng hẳn. Gỡ là **xoá hết**: container, cơ sở dữ liệu, ảnh đã tạo, bản sao lưu trong `/opt/gen-image/backups` và file `.env` (khoá, tài khoản AI). Muốn giữ dữ liệu thì chạy `sudo gen-image backup` rồi chép `/opt/gen-image/backups` và `/opt/gen-image/.env` ra nơi khác trước.

```bash
curl -fsSL https://raw.githubusercontent.com/notivn/gen-image-noti/main/install.sh | sudo bash -s -- --uninstall
```

Hoặc `sudo gen-image uninstall` (bản 0.1.1 trở lên). Gõ `XOA` để xác nhận. Docker và image đã tải vẫn giữ để cài lại nhanh. Dùng Cloudflare Tunnel thì xoá Public hostname cũ trong Cloudflare nếu không dùng nữa. Sau đó chạy lại lệnh cài ở bước 2.

## Lỗi hay gặp

### Không có HTTPS (trình duyệt báo lỗi chứng chỉ)

1. Kiểm tra DNS: `dig +short <tên miền>` phải ra IP của VPS.
2. Cloudflare: chuyển bản ghi sang **mây xám**, chờ Caddy lấy chứng chỉ, sau đó mới bật mây cam (SSL/TLS chọn Full (strict)).
3. Cổng 80 phải mở từ Internet (Let's Encrypt kiểm qua cổng 80). Xem tường lửa ở bước 7.
4. Xem nhật ký: `sudo gen-image logs caddy`. Let's Encrypt giới hạn số lần thử; sửa xong thì chờ khoảng 1 giờ nếu nhật ký báo `rateLimited`.

### Cổng 80 hoặc 443 đang bị chương trình khác dùng

```bash
sudo ss -ltnp '( sport = :80 or sport = :443 )'
```

Thường là `nginx` hoặc `apache2` có sẵn. Không dùng tới thì tắt: `sudo systemctl disable --now nginx`, rồi chạy lại lệnh cài. Máy đang chạy web khác cần cổng đó thì nên cài Gen Image lên VPS riêng.

### Hết RAM, dịch vụ tự khởi động lại

- Xem RAM: `free -h` và `sudo docker stats --no-stream`.
- Gateway ChatGPT dùng tới 2 GB khi tạo ảnh. Máy dưới 4 GB: trình cài đã thêm swap; vẫn thiếu thì chỉ bật một gateway: `sudo gen-image gateway disable chatgpt`.
- Thêm swap 2 GB bằng tay:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### Trang /setup báo mã thiết lập không đúng

Chép lại mã từ `.env` (không có dấu cách thừa). Thử sai nhiều lần thì chờ 15 phút. Hệ thống đã có người dùng thì `/setup` không dùng được nữa: đăng nhập bình thường, quên mật khẩu thì dùng `sudo gen-image reset-password <email>` (bảng lệnh ở trên).

> **Lưu ý:** Nhờ người khác hoặc AI hỗ trợ khi cài lỗi: chỉ gửi đoạn thông báo lỗi. Không gửi file `.env`, token GitHub, mật khẩu, token ChatGPT hay cookie Gemini.
