# Cài đặt Gen Image

> **Dành cho:** Người cài máy chủ (VPS) cho công ty.
> **Bạn nhận được:** Gen Image chạy trên VPS của bạn bằng một dòng lệnh, có HTTPS tự động, sao lưu hằng ngày và nút cập nhật trên giao diện.

Tên repo GitHub và tên image chưa cố định. Trong bài này `<chu-so-huu>/<ten-repo>` là chỗ bạn thay bằng tên repo do đội noti.vn gửi cho bạn (ví dụ dạng `tencongty/ten-du-an`).

## Cần chuẩn bị

- [ ] **VPS Ubuntu hoặc Debian** (bản còn được hỗ trợ), amd64 hoặc arm64, quyền root (`sudo`).
- [ ] **Cấu hình tối thiểu:** 2 vCPU, 4 GB RAM, 20 GB ổ đĩa trống. Gateway ChatGPT dùng tới 2 GB RAM khi tạo ảnh, Gemini khoảng 512 MB.
- [ ] **Một tên miền con riêng**, ví dụ `anh.congty.vn`.
- [ ] **Email quản trị** để Let's Encrypt gửi thông báo chứng chỉ HTTPS.
- [ ] **Tên repo** `<chu-so-huu>/<ten-repo>` do noti.vn gửi. Nếu repo riêng tư: **token GitHub classic** có quyền `read:packages` và `repo` (xem bước 3).
- [ ] **Cổng 80 và 443** mở từ Internet vào VPS (tường lửa của nhà cung cấp VPS và của máy).

Docker Engine và plugin `docker compose`: chưa có thì trình cài tự cài (qua `get.docker.com`).

## Làm từng bước

### 1. Trỏ tên miền về VPS

1. Vào trang quản lý DNS của tên miền.
2. Tạo bản ghi **A**: tên `anh` (hoặc tên bạn chọn), giá trị là IP của VPS.
3. Dùng Cloudflare: để **mây xám** (DNS only) trong lúc cài, để Caddy lấy được chứng chỉ.
4. Chờ vài phút rồi kiểm tra từ máy bất kỳ:

```bash
dig +short anh.congty.vn
```

Kết quả phải đúng IP của VPS. Chưa đúng thì chưa chạy bước 2.

### 2. Chạy lệnh cài

Đăng nhập VPS bằng SSH, dán lệnh dưới (thay tên miền, email, repo), Enter:

```bash
curl -fsSL https://raw.githubusercontent.com/<chu-so-huu>/<ten-repo>/main/install.sh | sudo bash -s -- --domain anh.congty.vn --email it@congty.vn --repo <chu-so-huu>/<ten-repo>
```

Repo riêng tư: dùng lệnh ở bước 3 thay cho lệnh trên.

Các tuỳ chọn:

| Tuỳ chọn                    | Bắt buộc          | Ý nghĩa                                                                         |
| --------------------------- | ----------------- | ------------------------------------------------------------------------------- |
| `--domain`                  | Có                | Tên miền đã trỏ về VPS ở bước 1.                                                |
| `--email`                   | Nên có            | Email nhận thông báo chứng chỉ HTTPS (ACME).                                    |
| `--repo`                    | Có                | `<chu-so-huu>/<ten-repo>` do noti.vn gửi.                                       |
| `--version X.Y.Z`           | Không             | Cài đúng một phiên bản. Bỏ trống = bản phát hành mới nhất.                      |
| `--token`                   | Khi repo riêng tư | Token GitHub classic (`read:packages` + `repo`).                                |
| `--gateways chatgpt,gemini` | Không             | Bật gateway AI nào. Mặc định bật cả hai. Ví dụ chỉ Gemini: `--gateways gemini`. |
| `--dir`                     | Không             | Thư mục cài. Mặc định `/opt/gen-image`.                                         |

### 3. Repo riêng tư: dùng token

1. GitHub → Settings → Developer settings → Personal access tokens → **Tokens (classic)** → Generate new token.
2. Tick `repo` và `read:packages`, đặt ngày hết hạn. Nên dùng tài khoản GitHub riêng cho máy chủ, chỉ quyền đọc.
3. Trên VPS, nhập token ẩn (không hiện trên màn hình, không lưu vào lịch sử lệnh), rồi cài:

```bash
read -rs GH_TOKEN
curl -fsSL -H "Authorization: token $GH_TOKEN" https://raw.githubusercontent.com/<chu-so-huu>/<ten-repo>/main/install.sh | sudo bash -s -- --domain anh.congty.vn --email it@congty.vn --repo <chu-so-huu>/<ten-repo> --token "$GH_TOKEN"
unset GH_TOKEN
```

Token chỉ được lưu ở hai chỗ: thông tin đăng nhập Docker trong `/root/.docker-gen-image` (để tải image) và biến `UPDATE_GITHUB_TOKEN` trong `.env` (chỉ tiến trình nền đọc, để kiểm tra bản mới). Trang web không bao giờ thấy token.

### 4. Trình cài làm gì

1. Kiểm tra máy (quyền root, RAM, ổ đĩa, cổng 80/443), cài Docker nếu thiếu.
2. Tạo thư mục `/opt/gen-image`, tải `docker-compose.yml`, `Caddyfile` đúng phiên bản.
3. Viết `.env` với các khoá ngẫu nhiên: `BETTER_AUTH_SECRET`, `ENCRYPTION_KEYS`, `POSTGRES_PASSWORD`, `SETUP_TOKEN`, `CHATGPT_GATEWAY_AUTH_KEY`, `GEMINI_GATEWAY_API_KEY`, `GEMINI_GATEWAY_ADMIN_PASSWORD`. File chỉ root đọc được.
4. Cài lệnh `gen-image` vào `/usr/local/bin`.
5. Tải image, chạy cập nhật cơ sở dữ liệu (`migrate`), khởi động các dịch vụ:
   - `db` (Postgres 18), `web` (giao diện), `worker` (tạo ảnh, kiểm tra bản mới 6 giờ/lần, dọn ảnh đã xoá),
   - `caddy` (HTTPS), `backup` (sao lưu hằng ngày), `updater` (cập nhật một chạm),
   - `chatgpt-gateway`, `gemini-gateway` (theo `--gateways`).
6. In ra địa chỉ `https://anh.congty.vn/setup` và **mã thiết lập** (`SETUP_TOKEN`).

### 5. Tạo quản trị viên đầu tiên

1. Mở `https://<tên miền>/setup` trên trình duyệt.
2. Nhập họ tên, email, mật khẩu và **Mã thiết lập (SETUP_TOKEN)** trình cài vừa in.
3. Bấm **Tạo quản trị viên**. Bạn vào thẳng trang **Tổng quan**.
4. Vào **Tài khoản**, bật **Xác thực 2 bước** (nên làm ngay với quản trị viên).

Quên mã thiết lập: `sudo grep '^SETUP_TOKEN=' /opt/gen-image/.env`. Mã chỉ dùng được khi hệ thống chưa có người dùng nào.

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

## Cài bằng tay (khi không dùng được trình cài)

1. Cài Docker Engine và plugin compose theo hướng dẫn của Docker.
2. Tạo thư mục và tải file cấu hình đúng phiên bản (thêm `-H "Authorization: token $GH_TOKEN"` nếu repo riêng tư):

```bash
sudo mkdir -p /opt/gen-image && cd /opt/gen-image
V=0.1.0
R=<chu-so-huu>/<ten-repo>
sudo curl -fsSLO https://raw.githubusercontent.com/$R/v$V/docker-compose.yml
sudo curl -fsSLO https://raw.githubusercontent.com/$R/v$V/Caddyfile
sudo curl -fsSL -o .env https://raw.githubusercontent.com/$R/v$V/.env.example
sudo chmod 600 .env
```

3. Sửa `.env` (`sudo nano .env`). Tối thiểu:
   - `APP_DOMAIN=anh.congty.vn`, `ACME_EMAIL=it@congty.vn`, `BETTER_AUTH_URL=https://anh.congty.vn`
   - `BETTER_AUTH_SECRET`, `ENCRYPTION_KEYS`, `POSTGRES_PASSWORD`, `SETUP_TOKEN`, `CHATGPT_GATEWAY_AUTH_KEY`, `GEMINI_GATEWAY_API_KEY`, `GEMINI_GATEWAY_ADMIN_PASSWORD`: mỗi biến một chuỗi ngẫu nhiên riêng, tạo bằng `openssl rand -base64 32`.
   - `GATEWAY_FAKE=0`, `COMPOSE_PROFILES=chatgpt-gateway,gemini-gateway,updater`
   - `APP_VERSION=0.1.0`, `UPDATE_REPO=<chu-so-huu>/<ten-repo>`, `HOST_PROJECT_DIR=/opt/gen-image`
4. Repo riêng tư: đăng nhập registry rồi mới tải image: `echo "$GH_TOKEN" | sudo docker login ghcr.io -u <tên GitHub> --password-stdin`.
5. Chạy:

```bash
cd /opt/gen-image
sudo docker compose pull && sudo docker compose up -d
```

6. Tạo quản trị viên như bước 5. Cài bằng tay thì không có lệnh `gen-image`; dùng `docker compose` trực tiếp trong `/opt/gen-image`.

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
- Gateway ChatGPT dùng tới 2 GB khi tạo ảnh. Máy dưới 4 GB: thêm swap, hoặc chỉ bật một gateway: `sudo gen-image gateway disable chatgpt`.
- Thêm swap 2 GB:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### Trang /setup báo mã thiết lập không đúng

Chép lại mã từ `.env` (không có dấu cách thừa). Thử sai nhiều lần thì chờ 15 phút. Hệ thống đã có người dùng thì `/setup` không dùng được nữa: đăng nhập bình thường, quên mật khẩu thì dùng `sudo gen-image reset-password <email>` (bảng lệnh ở trên).

> **Lưu ý:** Nhờ người khác hoặc AI hỗ trợ khi cài lỗi: chỉ gửi đoạn thông báo lỗi. Không gửi file `.env`, token GitHub, mật khẩu, token ChatGPT hay cookie Gemini.
