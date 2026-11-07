# Docker Setup — Development & Staging

> **Last reviewed: 2026-11-07**
>
> Hướng dẫn end-to-end chạy Docker compose cho cả **development** (local) và
> **staging** (VPS Cloud). Triết lý: **KISS + Zero-Trust Security Baseline**.

## Quy tắc chung (KISS)

1. **Mỗi môi trường có 1 cặp file:** compose + env. KHÔNG dùng `.env` chung.
   | Environment | Compose file | Env file |
   |-------------|--------------|----------|
| Development | `docker/docker-compose.development.yml` (+ `docker/docker-compose.infrastructure.development.yml`) | `docker/.env.fresh.development` |
| Staging | `docker/docker-compose.staging.yml` (+ `docker/docker-compose.infrastructure.staging.yml`) | `docker/.env.fresh.staging` |
   | Production | _chưa hỗ trợ — chưa có khách hàng thật_ | — |

2. **KHÔNG bake secrets vào image.** Tất cả qua `env_file:` hoặc GCP Secret Manager
   (xem [SECRETS_QUICKSTART.md](SECRETS_QUICKSTART.md)). Image chỉ chứa code.

3. **Profile selector ≠ runtime mode.** `COMPOSE_PROFILE_ENV` trong `docker/.env.fresh.*`
   chọn file env cho compose; `COMPOSE_APP_RUNTIME_ENV` (`development` / `production`) set
   runtime mode của container. Compose **không** interpolate `NODE_ENV` từ shell — shell env có
   precedence cao hơn `--env-file`, nên một biến `NODE_ENV` stray sẽ làm staging chạy
   sai runtime mode (bật Swagger + auto-migration).

4. **Mọi biến compose interpolate đều có prefix `COMPOSE_`.** Docker Compose resolve
   `${VAR}` theo thứ tự **shell environment (host) > `--env-file`** — nên nếu interpolate
   `${PORT}` / `${CORE_DB_HOST}` / … thì một biến "stray" trong shell (CI runner,
   `cross-env` leakage, shell profile cũ) sẽ **silently override** giá trị trong env file.
   Prefix `COMPOSE_` loại bỏ hoàn toàn khả năng này.

   - `docker/.env.fresh.*` giữ **hai lớp biến**: `COMPOSE_*` (chỉ compose dùng để
     interpolate) và tên gốc (`PORT`, `CORE_DB_HOST`, `REDIS_HOST`, `NODE_ENV`, … —
     app đọc trong container qua `env_file:`).
   - **Tên biến bên trong container KHÔNG đổi**: compose chỉ đổi phía interpolation
     (`PORT: "${COMPOSE_PORT}"` → container vẫn nhận `PORT`).
   - Khi viết compose mới và cần biến do **container shell** tự resolve (ví dụ
     `$REDIS_PASSWORD` trong `command:`), dùng `$$VAR` để escape — compose sẽ không
     interpolate, biến được resolve runtime từ env của container.
   - Danh sách đầy đủ 28 biến: [ENV.md → "Vì sao mọi biến interpolate của compose đều có prefix `COMPOSE_`"](ENV.md).

5. **Containers listen nội bộ network.** Muốn truy cập từ host → expose qua
   `127.0.0.1:HOST_PORT:CONTAINER_PORT` (dev) hoặc reverse proxy (staging).

6. **Mọi container** đều có:
   - `security_opt: [no-new-privileges:true]`
   - `cap_drop: [ALL]` + `cap_add: [CHOWN, SETUID, SETGID]` (+ `DAC_OVERRIDE` cho Postgres/Redis)
   - `healthcheck` (cho `depends_on: condition: service_healthy`)
   - `logging: json-file` với rotation (max-size 20m, max-file 3)
   - `restart: unless-stopped`

---

## Development (local Docker)

### Chuẩn bị (lần đầu)

```bash
# 1. Clone repo + cd vào
cd be-cryptocurrency-trading-app

# 2. Copy env + paste secrets
cp docker/.env.fresh.development.example docker/.env.fresh.development
# Xem docs/SECRETS_QUICKSTART.md để generate secrets

# 3. Chuẩn bị Firebase service account (chmod 644 để nestjs user trong container đọc được)
#    Nếu chưa có, app vẫn boot nhưng Firebase admin SDK không hoạt động.
./docker/scripts/ensure-firebase-perms.sh
```

### Bật infrastructure (Postgres + Redis only)

```bash
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.infrastructure.development.yml up -d
```

### Bật optional profiles (Kafka / ClickHouse / Timescale)

```bash
# Kafka — event bus cho outbox publisher driver=kafka
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.infrastructure.development.yml --profile kafka up -d

# ClickHouse — analytics / audit log
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.infrastructure.development.yml --profile clickhouse up -d

# TimescaleDB — market read store (`MARKET_READ_SOURCE=timescale`)
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.infrastructure.development.yml --profile timescale up -d

# Có thể bật nhiều profiles cùng lúc
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.infrastructure.development.yml \
  --profile kafka --profile clickhouse --profile timescale up -d
```

### Bật full stack (infrastructure + app)

```bash
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.development.yml up -d --build
```

`NODE_ENV=development` (runtime mode từ `COMPOSE_APP_RUNTIME_ENV` trong `docker/.env.fresh.development`) → Swagger UI bật tại `http://localhost:8081/api/docs`,
TypeORM auto-run migrations khi boot (không cần chạy thủ công).

### Smoke test

```bash
# 1. Healthcheck
curl -fsS http://127.0.0.1:8081/api/v1/health/ready
# Expect: 200 OK + JSON {status: "ok", ...}

# 2. Swagger UI
open http://127.0.0.1:8081/api/docs

# 3. Env audit
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.development.yml exec app npm run audit:config
# Expect: exit 0
```

### Tắt / dọn dẹp

```bash
# Tắt containers (giữ volumes)
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.development.yml down

# Tắt + XÓA volumes (reset hoàn toàn DB/Redis/Kafka/ClickHouse/Timescale data)
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.development.yml down -v
```

### Lệnh thường dùng

```bash
# Xem logs
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.development.yml logs -f app

# Vào shell container
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.development.yml exec app sh

# Chạy migration thủ công (override auto-migration)
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.development.yml exec app npm run db:migrate

# Restart 1 service
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.development.yml restart app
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
chmod 600 docker/.env.fresh.staging
nano docker/.env.fresh.staging   # paste secrets — xem docs/SECRETS_QUICKSTART.md

# 3. Chuẩn bị Firebase service account
mkdir -p /opt/kryptos-core/secrets
cp /path/to/firebase-service-account.json ./firebase-service-account.json
chmod 644 firebase-service-account.json
./docker/scripts/ensure-firebase-perms.sh
```

### Deploy infrastructure

```bash
# Core (Postgres + Redis always)
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.infrastructure.staging.yml up -d

# Optional — bật profiles khi cần test
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.infrastructure.staging.yml --profile kafka up -d
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.infrastructure.staging.yml --profile clickhouse up -d
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.infrastructure.staging.yml --profile timescale up -d
```

### Deploy app

```bash
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.staging.yml up -d --build
```

`NODE_ENV=production` (runtime mode từ `COMPOSE_APP_RUNTIME_ENV` trong `docker/.env.fresh.staging`) → KHÔNG có Swagger UI,
KHÔNG auto-migration. Phải chạy migration thủ công sau lần deploy đầu (và sau
mỗi lần có migration mới):

```bash
# Lần đầu hoặc khi có migration mới
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.staging.yml exec app npm run db:migrate:staging

# ClickHouse schema (nếu bật --profile clickhouse)
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.staging.yml exec clickhouse \
  clickhouse-client --host 127.0.0.1 --port 9000 \
  --query "$(cat docker/scripts/clickhouse-init.sql)"
```

### Smoke test

```bash
# 1. Healthcheck (trên VPS)
curl -fsS http://127.0.0.1:8083/api/v1/health/ready

# 2. Env audit
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.staging.yml exec app npm run audit:config

# 3. Verify các module quan trọng boot OK
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.staging.yml logs --tail=200 app | \
  grep -E '(ai-assistant|treasury-e2e|system-config|outbox-relay|deposit-watcher)'

# 4. End-to-end qua Cloudflare Tunnel (từ browser ngoài)
# https://api-crypto.kryptos-demo.dev/api/v1/health
```

### Logs / monitoring

```bash
# Real-time logs
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.staging.yml logs -f app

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
  -f docker/docker-compose.staging.yml pull app
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.staging.yml up -d --no-deps app

# Nếu rollback: chỉnh image tag trong docker-compose.staging.yml
# từ `crypto-backend:staging` → `crypto-backend:staging-rollback-YYYYMMDD`
# rồi chạy lại `docker compose ... up -d --no-deps app`
```

### Tắt / dọn dẹp

```bash
# Tắt app only (giữ infra)
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.staging.yml stop app

# Tắt toàn bộ stack
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.staging.yml down

# Tắt + XÓA volumes (CẨN THẬN — mất data)
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.staging.yml down -v
```

---

## Security baseline

Áp dụng cho MỌI container trong compose:

```yaml
security_opt:
  - no-new-privileges:true
cap_drop:
  - ALL
cap_add:
  - CHOWN
  - SETUID
  - SETGID
  # Thêm DAC_OVERRIDE cho Postgres/Redis để bind low ports / write data.
```

App container thêm:

```yaml
tmpfs:
  - /tmp:size=200M,mode=1777   # Writable /tmp không persist
logging:
  driver: json-file
  options: { max-size: 20m, max-file: 3 }
```

## Ports reference

| Service | Host port (dev) | Host port (staging) | Container port |
|---------|-----------------|---------------------|----------------|
| App (NestJS) | `8081` | `8083` | `3000` |
| Postgres | `15432` | _không expose_ | `5432` |
| Redis | `16379` | _không expose_ | `6379` |
| Kafka | `29092` | _không expose_ | `29092` |
| ClickHouse HTTP | `8123` | _không expose_ | `8123` |
| ClickHouse TCP | `9000` | _không expose_ | `9000` |
| TimescaleDB | `5433` | _không expose_ | `5432` |

Staging KHÔNG expose Postgres/Redis/etc ra host → container-to-container trong
cùng network. Nếu cần debug, SSH tunnel từ local:

```bash
ssh -L 15432:127.0.0.1:5432 deployer@<VPS_IP>  # Postgres
ssh -L 16379:127.0.0.1:6379 deployer@<VPS_IP>  # Redis
```

## Healthcheck endpoints

| Service | Endpoint / Command |
|---------|--------------------|
| App | `GET /api/v1/health/ready` |
| Postgres | `pg_isready -U ${CORE_DB_USERNAME} -d ${CORE_DB_NAME}` |
| Redis | `redis-cli ${REDIS_PASSWORD:+-a $REDIS_PASSWORD} ping` |
| Kafka | `kafka-broker-api-versions --bootstrap-server localhost:9092` |
| ClickHouse | `clickhouse-client --host 127.0.0.1 --port 9000 --query "SELECT 1"` |
| TimescaleDB | `pg_isready -U ${MARKET_TS_USERNAME} -d ${MARKET_TS_DB}` |

## Helper scripts

| Script | Mục đích |
|--------|---------|
| `docker/scripts/up.sh development\|staging` | Brings up stack (gọi `docker compose up`) |
| `docker/scripts/ensure-firebase-perms.sh` | chmod 644 `firebase-service-account.json` |
| `docker/scripts/compose-env.sh <env>` | Source để lấy COMPOSE_FILE / ENV_FILE paths |

## Troubleshooting

### App fail với `EACCES` khi đọc `firebase-service-account.json`

```bash
./docker/scripts/ensure-firebase-perms.sh
# Hoặc thủ công:
chmod 644 firebase-service-account.json
```

### Container restart liên tục (exit code 1)

```bash
# Xem logs
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.development.yml logs --tail=100 app

# Thường là env validation fail → check `.env.<env>` có đủ biến không
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.development.yml exec app npm run audit:config
```

### Postgres không nhận password mới sau rotate

```bash
# Xoá volume để reset (MẤT DATA)
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.development.yml down -v
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.development.yml up -d
```

### KISS checklist (verify trước khi commit compose changes)

- [ ] Không có secret nào hardcode trong compose file.
- [ ] Mỗi compose file có 1 file env tương ứng.
- [ ] Mỗi container có healthcheck.
- [ ] Mỗi container có security_opt + cap_drop/cap_add.
- [ ] Không có `latest:` tag — image phải có version tag cụ thể.
- [ ] Comments trong compose file ≤ 3 dòng (giải thích dài chuyển vào docs này).

## Liên quan

- [SECRETS_QUICKSTART.md](SECRETS_QUICKSTART.md) — generate + paste secrets.
- [DEPLOY-VPS-DEV.md](DEPLOY-VPS-DEV.md) — VPS OS-level setup (UFW, fail2ban, Cloudflare Tunnel).
- [ENV_CONFIG_USAGE.md](ENV_CONFIG_USAGE.md) — chi tiết từng biến env.
- [docs/security/secret-rotation.md](security/secret-rotation.md) — chu kỳ rotate.
