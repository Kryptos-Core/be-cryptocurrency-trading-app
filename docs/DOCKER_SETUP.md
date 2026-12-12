# Docker Setup — Development & Staging

> **Last reviewed: 2026-11-08**
>
> Hướng dẫn end-to-end chạy Docker compose cho cả **development** (local) và
> **staging** (VPS Cloud). Triết lý: **KISS**.

## Quy tắc chung (KISS)

1. **Mỗi môi trường có 1 cặp file:** compose + env. KHÔNG dùng `.env` chung.

   | Environment | Compose file | Env file (compose) | Env file (app config) |
   |-------------|--------------|--------------------|-----------------------|
   | Development | `docker/docker-compose.infrastructure.yml` + `docker/docker-compose.app.yml` | `docker/.env.fresh.development` | `.env.development` (repo root) |
   | Staging | `docker/docker-compose.infrastructure.yml` + `docker/docker-compose.app.yml` | `docker/.env.fresh.staging` | `.env.staging` (repo root) |
   | Production | _chưa hỗ trợ — chưa có khách hàng thật_ | — | — |

   - `docker/.env.*` = **giá trị dùng cho compose interpolation**: project name,
     volume prefix, published ports, credentials của infra.
   - `.env.*` ở repo root = **config của app** (NODE_ENV, secrets, DB creds...).
     App container nạp file này qua `env_file:`.

2. **KHÔNG bake secrets vào image.** Tất cả qua `env_file:` hoặc GCP Secret Manager
   (xem [SECRETS_QUICKSTART.md](SECRETS_QUICKSTART.md)). Image chỉ chứa code.

3. **Hostname khác nhau giữa host và container.**
   - App chạy **native trên host** (`bun dev`) → dùng `127.0.0.1` + host port
     (`CORE_DB_HOST=127.0.0.1`, `CORE_DB_PORT=15432`).
   - App chạy **trong container** → dùng service name của compose network
     (`CORE_DB_HOST=postgres`, `CORE_DB_PORT=5432`).
   - Khác biệt này được xử lý bằng `environment:` trong `docker-compose.app.yml`,
     chỉ override các biến host-specific. Không cần file env riêng cho app.

4. **Khi viết compose mới và cần biến do **container shell** tự resolve** (ví dụ
   `$REDIS_PASSWORD` trong `command:`), dùng `$$VAR` để escape — compose sẽ không
   interpolate, biến được resolve runtime từ env của container.

5. **Containers listen nội bộ network.** Muốn truy cập từ host → expose qua
   `127.0.0.1:HOST_PORT:CONTAINER_PORT` (dev) hoặc reverse proxy (staging).

6. **Mọi container** đều có:
   - `healthcheck` (cho `depends_on: condition: service_healthy`)
   - `restart: unless-stopped`

7. **`.dockerignore` đặt cạnh Dockerfile, không ở root.** Build context là repo
   root (`context: ..`), nhưng ignore file nằm ở `docker/Dockerfile.dockerignore`
   — Docker ưu tiên file `<tên-Dockerfile>.dockerignore` đặt cùng thư mục với
   Dockerfile. Pattern vẫn tính từ **root build context**, nên đường dẫn
   `docker/...` vẫn đúng. Yêu cầu Docker >= 20.10 (BuildKit).

---

## Development (local Docker)

### Chuẩn bị (lần đầu)

```bash
# 1. Clone repo + cd vào
cd be-cryptocurrency-trading-app

# 2. Copy env + paste secrets
cp docker/.env.fresh.development.example docker/.env.fresh.development
cp .env.development.example .env.development
# Xem docs/SECRETS_QUICKSTART.md để generate secrets

# 3. Chuẩn bị Firebase service account (chmod 644 để nestjs user trong container đọc được)
#    Nếu chưa có, app vẫn boot nhưng Firebase admin SDK không hoạt động.
chmod 644 firebase-service-account.json
```

### Bật infrastructure (Postgres + Redis only)

```bash
npm run docker:infra:up
```

Hoặc trực tiếp:

```bash
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.infrastructure.yml up -d
```

### Bật optional profiles (Kafka / ClickHouse / Timescale)

```bash
# Tất cả profiles cùng lúc
npm run docker:infra:up:all

# Hoặc từng profile
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.infrastructure.yml --profile kafka up -d
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.infrastructure.yml --profile clickhouse up -d
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.infrastructure.yml --profile timescale up -d
```

### Bật full stack (infrastructure + app)

```bash
npm run docker:up
```

Hoặc trực tiếp:

```bash
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.app.yml up -d --build
```

`NODE_ENV=development` (từ `docker/.env.fresh.development`) → Swagger UI bật tại `http://localhost:8081/api/docs`,
Drizzle migrations chạy qua script riêng (`npm run db:migrate`) trước khi boot app.

### Smoke test

```bash
# 1. Healthcheck
curl -fsS http://127.0.0.1:8081/api/v1/health/ready
# Expect: 200 OK + JSON {status: "ok", ...}

# 2. Swagger UI
open http://127.0.0.1:8081/api/docs

# 3. Env audit
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.app.yml exec app npm run audit:config
# Expect: exit 0
```

### Tắt / dọn dẹp

```bash
# Tắt containers (giữ volumes)
npm run docker:down

# Tắt + XÓA volumes (reset hoàn toàn DB/Redis/Kafka/ClickHouse/Timescale data)
npm run docker:infra:down:volumes
```

### Lệnh thường dùng

```bash
# Xem logs
npm run docker:logs

# Vào shell container
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.app.yml exec app sh

# Chạy migration thủ công (override auto-migration)
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.app.yml exec app npm run db:migrate

# Restart 1 service
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.app.yml restart app
```

---

## Staging (VPS Cloud)

> Staging = production-like nhưng KHÔNG CÓ khách hàng thật. Dùng để:
> - Demo cho recruiter qua Cloudflare Tunnel.
> - Test full pipeline (Kafka event bus, ClickHouse analytics, Timescale).
> - Verify deploy process trước khi promote lên production.

### Chuẩn bị VPS

Xem [DEPLOY-VPS-DEV.md](DEPLOY-VPS-DEV.md) cho phần OS-level setup
(UFW, fail2ban, auditd, Docker, cloudflared). Phần Docker cụ thể nằm trong doc này.

### Chuẩn bị app

```bash
ssh deployer@<VPS_IP>
cd /opt/kryptos-core/be-cryptocurrency-trading-app

# 1. Clone / pull code mới nhất
git pull origin develop

# 2. Copy env + paste secrets
cp docker/.env.fresh.staging.example docker/.env.fresh.staging
cp .env.staging.example .env.staging
chmod 600 docker/.env.fresh.staging .env.staging
nano docker/.env.fresh.staging   # paste secrets — xem docs/SECRETS_QUICKSTART.md

# 3. Chuẩn bị Firebase service account
mkdir -p /opt/kryptos-core/secrets
cp /path/to/firebase-service-account.json ./firebase-service-account.json
chmod 644 firebase-service-account.json
```

### Deploy infrastructure

```bash
# Core (Postgres + Redis always)
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.infrastructure.yml up -d

# Optional — bật profiles khi cần test
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.infrastructure.yml --profile kafka up -d
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.infrastructure.yml --profile clickhouse up -d
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.infrastructure.yml --profile timescale up -d
```

### Deploy app

```bash
npm run docker:staging:up
```

Hoặc trực tiếp:

```bash
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.app.yml up -d --build
```

`NODE_ENV=production` (từ `docker/.env.fresh.staging`) → KHÔNG có Swagger UI,
KHÔNG auto-migration. Phải chạy migration thủ công sau lần deploy đầu (và sau
mỗi lần có migration mới):

```bash
# Lần đầu hoặc khi có migration mới
npm run docker:staging:migrate

# ClickHouse schema (nếu bật --profile clickhouse)
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.app.yml exec clickhouse \
  clickhouse-client --host 127.0.0.1 --port 9000 \
  --query "$(cat docker/scripts/clickhouse-init.sql)"
```

### Smoke test

```bash
# 1. Healthcheck (trên VPS)
curl -fsS http://127.0.0.1:8083/api/v1/health/ready

# 2. Env audit
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.app.yml exec app npm run audit:config

# 3. Verify các module quan trọng boot OK
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.app.yml logs --tail=200 app | \
  grep -E '(ai-assistant|treasury-e2e|system-config|outbox-relay|deposit-watcher)'

# 4. End-to-end qua Cloudflare Tunnel (từ browser ngoài)
# https://api-crypto.kryptos-demo.dev/api/v1/health
```

### Logs / monitoring

```bash
# Real-time logs
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.app.yml logs -f app

# Container status + resource usage
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.CPUPerc}}\t{{.MemUsage}}"

# Disk usage
docker system df

# Audit log cho env changes (auditd trên VPS)
sudo ausearch -k env_change -ts recent
```

### Rollback image

```bash
# Tag image cũ trước khi rollback
docker tag crypto-backend:staging crypto-backend:staging-rollback-$(date +%Y%m%d)

# Pull image mới + restart app chỉ
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.app.yml pull app
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.app.yml up -d --no-deps app
```

### Tắt / dọn dẹp

```bash
# Tắt app only (giữ infra)
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.app.yml stop app

# Tắt toàn bộ stack
npm run docker:staging:down

# Tắt + XÓA volumes (CẨN THẬN — mất data)
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.app.yml down -v
```

---

## Ports reference

| Service | Host port (dev) | Host port (staging) | Container port |
|---------|-----------------|---------------------|----------------|
| App (NestJS) | `8081` | `8083` | `3000` |
| Postgres | `15432` | `15432` | `5432` |
| Redis | `16379` | `16379` | `6379` |
| Kafka | `29092` | `29092` | `29092` |
| ClickHouse HTTP | `8123` | `8123` | `8123` |
| ClickHouse TCP | `9000` | `9000` | `9000` |
| TimescaleDB | `5433` | `5433` | `5432` |

Host ports được khai báo trong `docker/.env.fresh.development` / `docker/.env.fresh.staging`.
Nếu cần debug staging từ local, dùng SSH tunnel:

```bash
ssh -L 15432:127.0.0.1:15432 deployer@<VPS_IP>  # Postgres
ssh -L 16379:127.0.0.1:16379 deployer@<VPS_IP>  # Redis
```

## Healthcheck endpoints

| Service | Endpoint / Command |
|---------|--------------------|
| App | `GET /api/v1/health/ready` |
| Postgres | `pg_isready -U ${CORE_DB_USERNAME} -d ${CORE_DB_NAME}` |
| Redis | `redis-cli -a '${REDIS_PASSWORD}' ping` |
| Kafka | `kafka-broker-api-versions --bootstrap-server localhost:9092` |
| ClickHouse | `clickhouse-client --host 127.0.0.1 --port 9000 --query "SELECT 1"` |
| TimescaleDB | `pg_isready -U ${MARKET_TS_USERNAME} -d ${MARKET_TS_DB}` |

## Helper scripts

| Script | Mục đích |
|--------|---------|
| `npm run docker:up` / `docker:up:build` | Full stack compose (development). `docker:up:build` rebuild image |
| `npm run docker:down` / `docker:down:volumes` | Tắt containers (giữ / xoá volumes) |
| `npm run docker:logs` / `docker:config` | Theo dõi logs / dump resolved compose config |
| `npm run docker:infra:up` / `docker:infra:down` | Chỉ infrastructure (development) |
| `npm run docker:infra:up:all` | Infrastructure + cả 3 profile (kafka, clickhouse, timescale) |
| `npm run docker:infra:down:volumes` | Xoá toàn bộ volumes của infrastructure |
| `npm run docker:staging:up` / `docker:staging:up:build` | Full stack compose (staging) |
| `npm run docker:staging:down` | Tắt staging stack |

## Troubleshooting

### App fail với `EACCES` khi đọc `firebase-service-account.json`

```bash
chmod 644 firebase-service-account.json
```

### Container restart liên tục (exit code 1)

```bash
# Xem logs
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.app.yml logs --tail=100 app

# Thường là env validation fail → check `.env.development` có đủ biến không
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.app.yml exec app npm run audit:config
```

### Postgres không nhận password mới sau rotate

```bash
# Xoá volume để reset (MẤT DATA)
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.infrastructure.yml down -v
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.infrastructure.yml up -d
```

### KISS checklist (verify trước khi commit compose changes)

- [ ] Không có secret nào hardcode trong compose file.
- [ ] Mỗi compose file có 1 file env tương ứng.
- [ ] Mỗi container có healthcheck.
- [ ] Không có `latest:` tag — image phải có version tag cụ thể.
- [ ] Comments trong compose file ≤ 3 dòng (giải thích dài chuyển vào docs này).

## Liên quan

- [SECRETS_QUICKSTART.md](SECRETS_QUICKSTART.md) — generate + paste secrets.
- [DEPLOY-VPS-DEV.md](DEPLOY-VPS-DEV.md) — VPS OS-level setup (UFW, fail2ban, Cloudflare Tunnel).
- [ENV_CONFIG_USAGE.md](ENV_CONFIG_USAGE.md) — chi tiết từng biến env.
- [docs/security/secret-rotation.md](security/secret-rotation.md) — chu kỳ rotate.
