# Secrets Quickstart

> **Last reviewed: 2026-11-07**
>
> Hướng dẫn 1 trang để operator generate + paste secrets vào `.env.development`,
> `.env.staging`, `docker/.env.fresh.development` hoặc `docker/.env.fresh.staging`).
> Sau incident leak 2026-09-07, **KHÔNG BAO GIỜ** commit file
> env có giá trị thật vào git — tất cả file `*.env.*` đã có trong `.gitignore`.

## 1. Generate tất cả secrets trong 1 lệnh

```bash
# macOS / Linux
openssl rand -base64 32

# Windows PowerShell
openssl rand -base64 32
```

> Script `scripts/generate-secrets.{sh,ps1}` đã bị gỡ bỏ — dùng lệnh `openssl` trực tiếp
> (mapping biến ↔ generator command ở bảng bên dưới).

Copy từng dòng vào file env tương ứng.

## 2. Mapping biến ↔ generator command

| Biến | Generator | Độ dài / format |
|------|-----------|-----------------|
| `CORE_DB_PASSWORD` | `openssl rand -base64 32` | 44 chars |
| `REDIS_PASSWORD` | `openssl rand -base64 32` | 44 chars |
| `MARKET_TS_PASSWORD` | `openssl rand -base64 32` | 44 chars |
| `JWT_SECRET` | `openssl rand -base64 64` | 88 chars |
| `WALLET_ENCRYPTION_KEY` | `openssl rand -hex 32` | 64 hex chars (AES-256) |
| `SEED_DATA_ENCRYPTION_KEY` | `openssl rand -hex 32` | 64 hex chars |
| `BINANCE_CREDENTIALS_ENCRYPTION_KEY` | `openssl rand -hex 32` | 64 hex chars |
| `PAYOS_CHECKSUM_KEY` | `openssl rand -hex 32` | 64 hex chars |

> **QUAN TRỌNG:** 3 encryption keys (`WALLET_ENCRYPTION_KEY`,
> `SEED_DATA_ENCRYPTION_KEY`, `BINANCE_CREDENTIALS_ENCRYPTION_KEY`) phải KHÁC
> NHAU. Nếu trùng, rotate 1 cái sẽ break dữ liệu của cái khác.

## 3. Third-party API keys (rotate trên dashboard provider)

| Provider | URL | Hành động |
|----------|-----|-----------|
| Binance Testnet | <https://testnet.binance.vision/> | API Management → Create new key |
| PayOS | <https://payos.vn/> | My apps → Sandbox app → lấy `client_id`, `api_key`, `checksum_key` |
| Vilao AI | <https://vilao.ai/> | Account → PAT → tạo mới |
| TronGrid | <https://trongrid.io/> | Tạo API key mới |
| WalletConnect / Reown | <https://cloud.reown.com/> | Tạo project mới |
| SMTP (Gmail) | <https://myaccount.google.com/apppasswords> | Tạo App Password mới |
| Cloudinary | <https://console.cloudinary.com/> | Settings → Security → Regenerate API secret |

## 4. Paste vào file env

```bash
# Dev local
cp .env.development.example .env.development
chmod 600 .env.development
nano .env.development   # paste secrets vào đúng vị trí

# Staging VPS
ssh deployer@<VPS_IP>
cd /opt/kryptos-core/be-cryptocurrency-trading-app
cp .env.staging.example .env.staging
chmod 600 .env.staging
nano .env.staging

# Docker (compose) — file env RIÊNG, KHÔNG dùng .env.development/.env.staging
cp docker/.env.fresh.development.example docker/.env.fresh.development       # dev
cp docker/.env.fresh.staging.example docker/.env.fresh.staging  # staging
chmod 600 docker/.env.fresh.development docker/.env.fresh.staging
nano docker/.env.fresh.development      # paste secrets
```

> **Docker env file có HAI lớp biến.** Ngoài tên gốc mà app đọc (vd. `CORE_DB_PASSWORD`,
> `REDIS_PASSWORD`), file `docker/.env.fresh.*` còn có bản `COMPOSE_*` (vd.
> `COMPOSE_CORE_DB_PASSWORD`, `COMPOSE_REDIS_PASSWORD`) — compose interpolate từ bản này.
> **Hai bản phải có CÙNG giá trị.** Bản `COMPOSE_*` tồn tại vì shell env của host có
> precedence cao hơn `--env-file`; nếu không prefix, một biến "stray" trong shell sẽ âm
> thầm ghi đè secret của bạn. Tên biến bên trong container **không đổi** — app vẫn đọc
> `CORE_DB_PASSWORD` / `REDIS_PASSWORD` qua `env_file:`. Bảng mapping đầy đủ:
> [ENV.md](ENV.md).

## 5. Verify env khớp schema

```bash
npm run audit:config
# Expect: exit 0 — không có biến nào "có trong .env nhưng không trong env.validation.ts"
```

Lệnh này so sánh `.env.*` ↔ `[src/config/env.validation.ts](../src/config/env.validation.ts)`
(`EnvironmentVariables` class + `envVarKeys` array). Nếu có biến nào có trong
file env mà KHÔNG có trong class, `ConfigService.get()` sẽ trả về `undefined`
→ app đọc sai giá trị.

## 6. Sau khi paste xong

```bash
# Dev: khởi động Docker stack
docker compose --env-file docker/.env.fresh.development -f docker/docker-compose.development.yml up -d --build

# Staging: sau khi `docker compose up -d --build`
docker compose --env-file docker/.env.fresh.staging -f docker/docker-compose.staging.yml exec app npm run db:migrate:staging
```

## 7. Quy trình rotate

Khi có leak hoặc tới hạn (chu kỳ rotate 90/180/365 ngày theo severity), xem
[security/secret-rotation.md](security/secret-rotation.md).

Quick checklist cho 1 secret:

```
[ ] Generate bằng script (openssl / script trên) — KHÔNG tự nghĩ ra
[ ] Backup giá trị cũ vào 1Password/KeePass trước khi xóa
[ ] Update giá trị mới trong .env (hoặc GCP Secret Manager nếu đã bật)
[ ] Restart service
[ ] Smoke-test tính năng liên quan
[ ] Xóa giá trị cũ từ provider dashboard (GCP key, Cloudinary secret, …)
[ ] Xóa khỏi clipboard + scratch files
```

## 8. Lưu ý bảo mật

- **KHÔNG** commit file `.env.development` / `.env.staging` (đã có trong `.gitignore`).
- **KHÔNG** paste secret vào chat / Slack / issue tracker.
- **KHÔNG** đặt secret trong Dockerfile / docker-compose file.
- **KHÔNG** dùng cùng secret giữa dev và staging (mỗi môi trường rotate riêng).
- Sau khi rotate, cập nhật "Last rotated" trong [security/secret-rotation.md](security/secret-rotation.md).

## Liên quan

- [DOCKER_SETUP.md](DOCKER_SETUP.md) — chi tiết chạy docker stack.
- [security/secret-rotation.md](security/secret-rotation.md) — chu kỳ rotate + quy trình theo từng secret.
- [security/incidents/2026-09-07-secret-leak.md](security/incidents/2026-09-07-secret-leak.md) — incident gốc.
- [SECURITY_INCIDENT_RUNBOOK.md](SECURITY_INCIDENT_RUNBOOK.md) — runbook tổng.
