# Deploy Crypto Trading BE — VPS Development

> **Last reviewed: 2026-09-07**
> **Status: ✅ DEPLOYED & RUNNING**
> **VPS: Ubuntu 24.04 LTS | Domain: maxnoah.io.vn**

> Hướng dẫn deploy `be-cryptocurrency-trading-app` lên VPS Cloud với Cloudflare Tunnel + Access.
> Đọc kỹ `/opt/VPS-DEV-PLAN.md` và `/opt/DEPLOYMENT-PROGRESS.md` để biết chi tiết.

> **⚠️ Secret hygiene (2026-09-07):** Sau sự cố secret leak, KHÔNG bake secrets thẳng vào image. Tất cả secrets phải đến từ GCP Secret Manager (`SECRET_MANAGER_PROJECT_ID`), inject qua `bootstrap-secrets.ts` + `secret-manager.module.ts`. Xem [`security/incidents/2026-09-07-secret-leak.md`](security/incidents/2026-09-07-secret-leak.md) và [`security/secret-rotation.md`](security/secret-rotation.md) trước khi rotate.

---

## ✅ Deployment Status

| Component | Status | URL/Port |
|-----------|--------|----------|
| NestJS Backend | ✅ Running | `https://api-kryptos-core.maxnoah.io.vn` |
| Postgres 16 | ✅ Running | `127.0.0.1:15432` (SSH tunnel only) |
| Redis 7 | ✅ Running | `127.0.0.1:16379` (SSH tunnel only) |
| Cloudflare Tunnel | ✅ Running | systemd service active |
| Health Check | ✅ Pass | `GET /api/v1/health` returns 200 |
| Bull Board UI | ✅ Running | `/admin/queues` (admin JWT only) |
| Secret Manager | ✅ Wired | GCP Secret Manager via `bootstrap-secrets.ts` |
| AI Assistant (Vilao LLM) | ✅ Wired | rate-limit + daily budget Redis guard |
| Treasury E2E config | ✅ DB-first | ACTIVE row per env, runtime override |
| System Config runtime | ✅ DB+Redis | hot-reload qua pub/sub |

---

## 1. Kiến trúc tổng quan

```
[Recruiter browser]
       |
       v (HTTPS + email OTP)
[Cloudflare Edge]
       |
       v (Cloudflare Tunnel, outbound-only)
[cloudflared daemon tren VPS]
       |
       v (localhost:8081)
[NestJS crypto BE container]
       |
       +---> postgres (TimescaleDB, Redis, Kafka, ClickHouse - cung Docker network)
```

**Domain (ví dụ):** `https://crypto.kryptos-demo.dev` (FE) và `https://api-crypto.kryptos-demo.dev` (BE)

---

## 2. Secrets cần rotate TRƯỚC khi deploy

> **Quy trình mới (sau sự cố 2026-09-07):**
>
> 1. KHÔNG paste thẳng secret vào `.env.development` và commit. Repo đã purge `.env.development` khỏi git history bằng `git-filter-repo`.
> 2. Secrets được lưu trong GCP Secret Manager dưới project `SECRET_MANAGER_PROJECT_ID`. App pull lúc boot qua `bootstrap-secrets.ts`.
> 3. Local dev có thể dùng `secret-manager-bootstrap.sh` (xem `scripts/setup-secret-manager.sh`) để fetch xuống `/run/secrets/*.env` rồi mount vào container.
> 4. Sau khi boot, chạy `npm run audit:config` để verify env thực tế khớp với `env.validation.ts`.

Lưu các giá trị mới vào `1Password/KeePass`. **KHÔNG commit lên git.**

### 2.1. Self-generated (chạy trên máy local)

```bash
openssl rand -base64 32   # CORE_DB_PASSWORD
openssl rand -base64 32   # REDIS_PASSWORD
openssl rand -base64 32   # MARKET_TS_PASSWORD
openssl rand -base64 64   # JWT_SECRET
openssl rand -hex 32      # WALLET_ENCRYPTION_KEY
openssl rand -hex 32      # SEED_DATA_ENCRYPTION_KEY
openssl rand -hex 32      # BINANCE_CREDENTIALS_ENCRYPTION_KEY
openssl rand -hex 32      # PAYOS_CHECKSUM_KEY
```

### 2.2. Third-party API keys (revoke trên dashboard provider)

| Provider | Hành động |
|---|---|
| https://testnet.binance.vision | Revoke API key cũ, tạo key mới riêng cho VPS |
| https://vilao.ai | Revoke PAT cũ, tạo PAT mới (set spending limit) |
| https://trongrid.io | Revoke key cũ, tạo key mới |
| https://myaccount.google.com/apppasswords | Revoke App Password cũ của `paperclip.health.dev@gmail.com`, tạo cái mới |
| https://cloud.reown.com | Tạo project mới tên "Kryptos Core Dev VPS" |
| https://cloudinary.com | Tạo cloud account mới riêng cho VPS |
| https://payos.vn | Tạo sandbox app mới riêng cho VPS |

---

## 3. Setup Cloudflare Tunnel

### 3.1. Đăng ký Cloudflare + mua domain

1. Đăng ký tài khoản Cloudflare tại https://dash.cloudflare.com/sign-up.
2. Mua domain (ví dụ `kryptos-demo.dev`) qua Cloudflare Registrar hoặc transfer domain hiện có về Cloudflare.
3. Trong Cloudflare dashboard, vào **Zero Trust** → **Networks** → **Tunnels** → **Create a tunnel**:
   - Tunnel type: **Cloudflared**
   - Name: `wat-vps-tunnel`
   - Save → copy **Tunnel token** JSON.

### 3.2. Cài cloudflared trên VPS

```bash
curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
echo 'deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared focal main' | sudo tee /etc/apt/sources.list.d/cloudflared.list
sudo apt update && sudo apt install -y cloudflared
```

### 3.3. Cấu hình tunnel

```bash
sudo mkdir -p /etc/cloudflared
sudo nano /etc/cloudflared/credentials.json   # paste tunnel token JSON
sudo chmod 600 /etc/cloudflared/credentials.json

sudo nano /etc/cloudflared/config.yml
```

Nội dung `config.yml`:
```yaml
tunnel: <TUNNEL_ID>
credentials-file: /etc/cloudflared/credentials.json

ingress:
  - hostname: api-crypto.kryptos-demo.dev
    service: http://127.0.0.1:8081
  - hostname: crypto.kryptos-demo.dev
    service: http://127.0.0.1:8084
  - hostname: apk.kryptos-demo.dev
    service: http://127.0.0.1:8085
  # Flight services (same tunnel):
  - hostname: api-flight.kryptos-demo.dev
    service: http://127.0.0.1:8082
  - hostname: flight.kryptos-demo.dev
    service: http://127.0.0.1:8083
  - service: http_status:404
```

Trong Cloudflare DNS dashboard, thêm CNAME records:
- `api-crypto` → `<TUNNEL_ID>.cfargotunnel.com` (Proxied)
- `crypto` → `<TUNNEL_ID>.cfargotunnel.com` (Proxied)
- `apk` → `<TUNNEL_ID>.cfargotunnel.com` (Proxied)

```bash
sudo cloudflared service install
sudo systemctl enable cloudflared
sudo systemctl start cloudflared
sudo systemctl status cloudflared
```

### 3.4. Cloudflare Access (bảo vệ portal)

Trong **Zero Trust** → **Access** → **Applications** → **Add an application** → **Self-hosted**:

- Name: `Crypto Trading Demo`
- Domains: `crypto.kryptos-demo.dev`, `api-crypto.kryptos-demo.dev`, `apk.kryptos-demo.dev`
- Session duration: 24 hours
- Identity providers: **One-time PIN**
- Policies:
  - Policy name: `Allow recruiters`
  - Action: **Allow**
  - Include:
    - Emails: paste danh sách email nhà tuyển dụng (mỗi dòng 1 email)
    - HOẶC Email list: tạo list `Recruiters` trước rồi chọn

---

## 4. Cài đặt OS-level trên VPS

```bash
# 1. SSH vào VPS với user root, đổi password, tạo deployer
adduser deployer
usermod -aG sudo deployers
echo "deployer ALL=(ALL) NOPASSWD:ALL" | sudo tee /etc/sudoers.d/deployer

# 2. SSH key-only auth
sudo nano /etc/ssh/sshd_config
# Set:
#   PermitRootLogin no
#   PasswordAuthentication no
#   PubkeyAuthentication yes
#   AllowUsers deployer
sudo systemctl restart sshd

# 3. Auto security updates
sudo apt install -y unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades

# 4. Fail2ban
sudo apt install -y fail2ban
cat <<'EOF' | sudo tee /etc/fail2ban/jail.local
[DEFAULT]
bantime = 3600
findtime = 600
maxretry = 5

[sshd]
enabled = true
port = ssh
filter = sshd
logpath = /var/log/auth.log
maxretry = 3
bantime = 7200
EOF
sudo systemctl restart fail2ban

# 5. Auditd
sudo apt install -y auditd
cat <<'EOF' | sudo tee /etc/audit/rules.d/10-env-files.rules
-w /opt/crypto-trading/ -p wa -k env_change
-w /opt/flight-booking/ -p wa -k env_change
-w /etc/cloudflared/ -p wa -k cloudflared_change
-w /etc/ssh/sshd_config -p wa -k sshd_change
EOF
sudo augenrules --load
sudo systemctl restart auditd

# 6. UFW — CHỈ mở SSH
sudo apt install -y ufw
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow ssh
sudo ufw --force enable

# 7. Swap 4GB
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# 8. Docker + Compose v2
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
sudo usermod -aG docker deployer
newgrp docker
docker compose version   # verify v2
```

---

## 5. Filesystem layout

```bash
sudo mkdir -p /opt/crypto-trading/be-cryptocurrency-trading-app
sudo mkdir -p /opt/crypto-trading/fe-cryptocurrency-trading-app
sudo mkdir -p /opt/flight-booking/be-flight-booking
sudo mkdir -p /opt/flight-booking/fe-flight-booking
sudo mkdir -p /opt/shared/scripts
sudo mkdir -p /opt/backups
sudo chown -R deployer:deployer /opt/crypto-trading /opt/flight-booking /opt/shared /opt/backups
```

---

## 6. Clone code + tạo `.env.development`

```bash
cd /opt/crypto-trading/be-cryptocurrency-trading-app
git clone <git-repo-url> .

# Copy file example, sau do edit de set gia tri that
cp .env.development.example .env.development
nano .env.development
# Paste cac secret moi tu 1Password:
#   CORE_DB_PASSWORD, REDIS_PASSWORD, MARKET_TS_PASSWORD
#   JWT_SECRET, WALLET_ENCRYPTION_KEY, SEED_DATA_ENCRYPTION_KEY
#   BINANCE_CREDENTIALS_ENCRYPTION_KEY, PAYOS_CHECKSUM_KEY
#   BINANCE_TESTNET_API_KEY/SECRET, VILAO_API_KEY, TRON_GRID_API_KEY
#   SMTP_USER/PASS, REOWN_PROJECT_ID, CLOUDINARY_*, PAYOS_*
#
# Set cac bien sau cho production-like:
#   NODE_ENV=production
#   CORS_ORIGIN=https://crypto.kryptos-demo.dev,https://apk.kryptos-demo.dev
#   APP_HOSTNAME=crypto.kryptos-demo.dev
#   APP_PUBLIC_URL=https://crypto.kryptos-demo.dev
#   BIND_HOST=127.0.0.1
#
# (Optional) Set rieng SWAGGER_ENABLED=true neu muon giu Swagger UI cho recruiter xem API.

chmod 600 .env.development
```

---

## 7. Tạo docker-compose.development.yml MỚI cho service `app`

> **Cập nhật 2026-09-06:** 3 Go services (`market-aggregator`,
> `matching-engine`, `public-ws-gateway`) đã được gỡ khỏi repo. File
> `docker-compose.development.yml` hiện tại chỉ chứa service `app` duy nhất
> (NestJS). Không cần copy Go services.

File `docker-compose.development.yml` cần include infra và định nghĩa service `app`:

```yaml
include:
  - ./docker-compose.infrastructure.development.yml

x-security-app: &security-app
  security_opt:
    - no-new-privileges:true
  cap_drop:
    - ALL
  cap_add:
    - CHOWN
    - SETUID
    - SETGID
    - DAC_OVERRIDE
  read_only: false
  tmpfs:
    - /tmp:size=200M,mode=1777

services:
  app:
    build:
      context: .
      dockerfile: Dockerfile.prod
      target: production
      args:
        - NODE_ENV=production
    container_name: crypto-app
    image: crypto-backend:dev
    restart: unless-stopped
    ports:
      - "127.0.0.1:8081:3000"
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    env_file:
      - .env.development
    environment:
      NODE_ENV: production
      CORE_DB_HOST: postgres
      REDIS_HOST: redis
      PORT: 3000
      CORS_ORIGIN: ${CORS_ORIGIN}
    healthcheck:
      test: ["CMD", "wget", "--no-verbose", "--tries=1", "--spider", "http://127.0.0.1:3000/api/v1/health"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 60s
    networks:
      - crypto-trading-network
    volumes:
      - ./logs:/app/logs:rw
    deploy:
      resources:
        limits:
          cpus: '1.5'
          memory: 1.5G
        reservations:
          cpus: '0.3'
          memory: 384M
    logging:
      driver: "json-file"
      options:
        max-size: "20m"
        max-file: "3"
    <<: *security-app
```

---

## 8. Deploy infrastructure + app

```bash
cd /opt/crypto-trading/be-cryptocurrency-trading-app

# 1. Pull images
sudo docker compose --env-file .env.development \
  -f docker-compose.infrastructure.development.yml \
  --profile kafka --profile clickhouse --profile timescale \
  pull

# 2. Start infrastructure (KHONG bat optional profiles neu khong can)
sudo docker compose --env-file .env.development \
  -f docker-compose.infrastructure.development.yml \
  up -d

# 3. Verify infrastructure
sudo docker compose --env-file .env.development \
  -f docker-compose.infrastructure.development.yml \
  ps

# 4. Build + start app
sudo docker compose --env-file .env.development \
  -f docker-compose.development.yml \
  up -d --build

# 5. Run migrations (CRITICAL - first deploy only)
sudo docker compose --env-file .env.development \
  -f docker-compose.development.yml \
  exec app npm run db:migrate:prod

# 6. Verify
curl -fsS http://127.0.0.1:8081/api/v1/health

# 7. Verify env khớp schema (sau khi rotate secrets)
sudo docker compose --env-file .env.development \
  -f docker-compose.development.yml \
  exec app npm run audit:config

# 8. Verify các module mới khởi động OK
sudo docker compose -f docker-compose.development.yml logs --tail=200 app | grep -E '(ai-assistant|treasury-e2e|system-config|outbox-relay|deposit-watcher)'
```

---

## 9. Build Flutter Web + APK

> **Lưu ý 2026-09-07:** FE build phải có `--dart-define=AI_HELP_DESK_ENABLED=true` để bật widget AI Assistant trong app. Nếu `VILAO_API_KEY` không có, FE tự ẩn widget.

### 9.1. Build trên máy local (Windows)

```powershell
cd D:\Sources\cryptocurrency-trading-app\fe-cryptocurrency-trading-app

flutter pub get

# Web build
flutter build web --release `
  --dart-define=BASE_URL=https://api-crypto.kryptos-demo.dev/api/v1 `
  --dart-define=ENV=production `
  --dart-define=ONCHAIN_OPERATOR_MODE=sandbox `
  --dart-define=ABOUT_URL=https://apk.kryptos-demo.dev/about `
  --dart-define=APP_NAME="Kryptos Core (Dev)" `
  --dart-define=AI_HELP_DESK_ENABLED=true

# APK build (optional)
flutter build apk --release `
  --dart-define=BASE_URL=https://api-crypto.kryptos-demo.dev/api/v1 `
  --dart-define=ENV=production `
  --dart-define=ONCHAIN_OPERATOR_MODE=sandbox
```

### 9.2. Upload lên VPS

```powershell
# Tao thu muc nginx static serve tren VPS truoc:
# /opt/shared/nginx-crypto-fe/html/

scp -r D:\Sources\cryptocurrency-trading-app\fe-cryptocurrency-trading-app\build\web\* `
  deployer@<IP-VPS>:/opt/shared/nginx-crypto-fe/html/

scp D:\Sources\cryptocurrency-trading-app\fe-cryptocurrency-trading-app\build\app\outputs\flutter-apk\app-release.apk `
  deployer@<IP-VPS>:/opt/shared/nginx-crypto-fe/html/downloads/kryptos-core-v1.0.0.apk
```

### 9.3. Nginx container serve Flutter + APK

Tạo `/opt/shared/nginx-crypto-fe/docker-compose.yml`:

```yaml
services:
  nginx:
    image: nginx:1.27-alpine
    container_name: nginx-crypto-fe
    restart: unless-stopped
    ports:
      - "127.0.0.1:8084:80"
    volumes:
      - ./html:/usr/share/nginx/html:ro
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    cap_add:
      - CHOWN
      - SETUID
      - SETGID
    read_only: true
    tmpfs:
      - /var/cache/nginx:size=50M
      - /var/run:size=10M
    logging:
      driver: "json-file"
      options:
        max-size: "20m"
        max-file: "3"
```

`/opt/shared/nginx-crypto-fe/nginx.conf`:

```nginx
server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;

    # Serve Flutter Web
    location / {
        try_files $uri $uri/ /index.html;
        add_header Cache-Control "public, max-age=3600";
    }

    # Serve APK download
    location /downloads/ {
        alias /usr/share/nginx/html/downloads/;
        add_header Content-Disposition "attachment";
    }

    # Security headers (helmet-style)
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
}
```

```bash
cd /opt/shared/nginx-crypto-fe
sudo docker compose up -d
```

---

## 10. Verify end-to-end

```bash
# 1. Local health check (tren VPS)
curl -fsS http://127.0.0.1:8081/api/v1/health

# 2. Test Cloudflare Tunnel
sudo systemctl status cloudflared
sudo journalctl -u cloudflared -n 50

# 3. Tu browser, truy cap:
# https://crypto.kryptos-demo.dev -> Cloudflare Access OTP -> Flutter Web load
# https://apk.kryptos-demo.dev -> Trang tai APK
# https://api-crypto.kryptos-demo.dev/api/v1/health -> 200 OK (qua Cloudflare Access)

# 4. Test fail2ban (SSH sai key 3 lan)
sudo fail2ban-client status sshd
```

---

## 11. Rollback procedure

### 11.1. Rollback 1 service

```bash
cd /opt/crypto-trading/be-cryptocurrency-trading-app
sudo docker compose --env-file .env.development \
  -f docker-compose.development.yml \
  restart app
```

### 11.2. Rollback toàn bộ stack

```bash
cd /opt/crypto-trading/be-cryptocurrency-trading-app
sudo docker compose --env-file .env.development \
  -f docker-compose.infrastructure.development.yml \
  -f docker-compose.development.yml \
  down

# Restore tu backup
ls /opt/backups/db/
pg_restore -h 127.0.0.1 -U crypto_user -d crypto_trading_platform /opt/backups/db/crypto-2026-XX-XX.sql
```

### 11.3. Revoke tất cả secrets nếu bị compromise

1. SSH vào VPS, kill all containers: `sudo docker compose down` (cho cả 2 project).
2. Rotate TẤT CẢ secrets (Section 2).
3. Rotate TẤT CẢ third-party API keys.
4. Tạo Cloudflare Tunnel mới (revoke tunnel cũ).
5. Restore `.env.development` từ 1Password.
6. `docker compose up -d` lại.
7. Verify Cloudflare Access logs: https://dash.cloudflare.com → Zero Trust → Logs.

---

## 12. Monitoring & Logs

```bash
# Container status
sudo docker ps -a

# Logs (real-time)
sudo docker compose -f docker-compose.development.yml logs -f app

# Disk usage
sudo docker system df

# Memory/CPU per container
sudo docker stats

# Audit log (file changes to .env)
sudo ausearch -k env_change -ts recent
```

---

## 13. Backup & restore

### 13.1. Weekly DB dump (cron)

```bash
# /etc/cron.weekly/crypto-db-dump
cat <<'EOF' | sudo tee /etc/cron.weekly/crypto-db-dump
#!/usr/bin/env bash
set -euo pipefail
TIMESTAMP=$(date +%Y%m%d)
BACKUP_DIR=/opt/backups/db
mkdir -p "$BACKUP_DIR"

sudo docker exec crypto-trading-dev-postgres \
  pg_dump -U crypto_user -d crypto_trading_platform \
  > "$BACKUP_DIR/crypto-postgres-$TIMESTAMP.sql"

# Cleanup: giu 2 tuan
find "$BACKUP_DIR" -name "crypto-postgres-*.sql" -mtime +14 -delete
EOF
sudo chmod +x /etc/cron.weekly/crypto-db-dump
```

### 13.2. Snapshot toàn bộ VPS

Trước/sau deploy quan trọng, tạo snapshot qua cloud provider dashboard (BizFly, Vultr, DigitalOcean, AWS Lightsail, ...).

---

## 14. Khi promote lên staging/production

> Sau khi dev demo xong, KHÔNG reuse `.env.development` cho staging/prod. Tạo `.env.staging` / `.env.prod` riêng với:
> - DB_PASS, REDIS_PASSWORD, JWT_SECRET MỚI (rotate lại)
> - HTTPS chặt (không qua Cloudflare Tunnel)
> - Caddy + auto-SSL thay cho Cloudflare Tunnel
> - Monitoring stack (Prometheus + Grafana)
> - WAF rules
> - Backup daily + S3
