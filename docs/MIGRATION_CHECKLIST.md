# Migration Checklist

> Last reviewed: 2026-11-07 — verified against `docker/docker-compose.staging.yml`, `docker/docker-compose.infrastructure.staging.yml`, `docker/.env.fresh.staging.example`, `package.json`.

Checklist cực ngắn để bring up **staging** stack trên server mới theo trạng thái final đã harden.

> **Lưu ý:** repo **không** có `docker-compose.prod.yml` / `.env.prod`. Môi trường
> production-like hiện tại là **staging** (`docker/docker-compose.staging.yml` +
> `docker/.env.fresh.staging`). Chi tiết OS-level setup: [`DEPLOY-VPS-DEV.md`](DEPLOY-VPS-DEV.md).

## 0) Secret hygiene (BẮT BUỘC sau sự cố 2026-09-07)

> Tham chiếu: [`security/incidents/2026-09-07-secret-leak.md`](security/incidents/2026-09-07-secret-leak.md) và [`security/secret-rotation.md`](security/secret-rotation.md).

- Trước khi deploy, đảm bảo `docker/.env.fresh.staging` KHÔNG nằm trong git history (đã purge bằng `git-filter-repo`).
- Secrets production đến từ GCP Secret Manager (`USE_SECRET_MANAGER=true` + `GOOGLE_CLOUD_PROJECT`), inject qua `bootstrap-secrets.ts` + `secret-manager.module.ts`. Không bake env thẳng vào image.
- Sau khi bring-up, chạy `npm run audit:config` để verify runtime settings khớp whitelist.
- Verify `.gitignore` chứa `.env`, `.env.*` trước khi commit bất kỳ file config nào.

## 1) Vào repo

```bash
cd /opt/kryptos-core/be-cryptocurrency-trading-app
```

## 2) Chuẩn bị `docker/.env.fresh.staging`

```bash
cp docker/.env.fresh.staging.example docker/.env.fresh.staging
chmod 600 docker/.env.fresh.staging
nano docker/.env.fresh.staging   # paste secrets — xem docs/SECRETS_QUICKSTART.md
```

Đảm bảo ít nhất các biến sau có giá trị thật:
- `BIND_HOST=127.0.0.1` (và bản compose `COMPOSE_BIND_HOST=127.0.0.1`)
- `APP_HOSTNAME=<domain>` (và bản compose `COMPOSE_APP_HOSTNAME=<domain>`)
- `CORE_DB_*` (host, port, username, password, name) — app đọc tên gốc qua `env_file:`,
  compose đọc bản `COMPOSE_CORE_DB_*`
- `REDIS_PASSWORD` (và `COMPOSE_REDIS_PASSWORD`)
- `JWT_SECRET`
- `WALLET_ENCRYPTION_KEY`, `SEED_DATA_ENCRYPTION_KEY`, `BINANCE_CREDENTIALS_ENCRYPTION_KEY` (3 key khác nhau)
- `REOWN_PROJECT_ID`
- `USE_SECRET_MANAGER=true` + `GOOGLE_CLOUD_PROJECT=<GCP project>` (nếu dùng Secret Manager)
- toàn bộ DB/app secrets production khác (rotate mới hoàn toàn, không reuse từ dev)

## 3) Bring up infrastructure

```bash
# Core (PostgreSQL + Redis)
sudo docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.infrastructure.staging.yml up -d

# Optional profiles
sudo docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.infrastructure.staging.yml --profile kafka up -d
sudo docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.infrastructure.staging.yml --profile clickhouse up -d
sudo docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.infrastructure.staging.yml --profile timescale up -d
```

Verify:

```bash
sudo docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.infrastructure.staging.yml ps
```

## 4) Chạy migrations

Staging chạy `NODE_ENV=production` (runtime mode từ `COMPOSE_APP_RUNTIME_ENV`) → **KHÔNG auto-migrate**. Phải chạy thủ công:

```bash
sudo docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.staging.yml up -d --build

sudo docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.staging.yml exec app npm run db:migrate:staging
```

## TypeORM `ALTER TYPE ... ADD VALUE`

Backend cấu hình `migrationsTransactionMode: 'each'` trong `src/config/data-source.ts`, trong khi PostgreSQL cấm `ALTER TYPE ... ADD VALUE` bên trong transaction. Với migration thêm enum value, dùng pattern trong `src/migrations/1700000002000-AddAuthSecurityCategoryToSystemConfigs.ts`: nếu `queryRunner.isTransactionActive` thì commit, chạy `ALTER TYPE` trên connection không có transaction, rồi `startTransaction()` lại. Migration mẫu thêm `auth_security` vào `system_configs_category_enum`; không sửa migration đã deploy.

## 5) (Removed) Bring up monitoring stack

_Moved 2026-09-06 — Prometheus/Grafana/Alertmanager stack đã được gỡ khỏi repo._

## 6) Nếu vừa đổi bind host / published ports, recreate service bị ảnh hưởng

Ví dụ với TimescaleDB + ClickHouse:

```bash
sudo docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.infrastructure.staging.yml \
  up -d --force-recreate timescaledb clickhouse
```

## 7) Verify health

```bash
curl -fsS http://127.0.0.1:8083/api/v1/health/ready
```

## 8) Verify listening ports

Staging **KHÔNG** expose Postgres/Redis/Kafka/ClickHouse/TimescaleDB ra host — chỉ app `8083`.

```bash
ss -ltnp | grep -E ':(8083)\b'
```

Expected:
- public (loopback-bound): `8083` (app)
- local-only trong container network: `5432`, `5433`, `6379`, `8123`, `9000`, `9092`

## 9) Final sanity check

- Backend healthy tại `/api/v1/health/ready`
- Bull Board UI healthy tại `/admin/queues` (nếu expose)
- DB + infra ports không public ra Internet
- Nếu Telegram alerts được bật: gửi test alert end-to-end
- `npm run audit:config` pass (runtime settings khớp whitelist)

## 10) Outbox + Worker state (2026-09-07)

Sau khi migrations xong và app khởi động:

```bash
# Relay chạy 1 instance (Redis lock) — kiểm tra không có 2 instance cùng drain
docker logs kryptos-core-app-staging 2>&1 | grep -i 'outbox-relay'

# DLQ counter — nếu tăng liên tục, xem logs để biết bounded-retry policy
docker logs kryptos-core-app-staging 2>&1 | grep -i 'outbox.dlq'

# Redis pub/sub cho ledger/wallet updates — 1 subscriber per worker
docker logs kryptos-core-app-staging 2>&1 | grep -i 'pubsub'
```

Nếu relay không chạy → kiểm tra Redis lock `outbox:relay:lock` đang bị giữ bởi crashed instance: xóa key sau khi verify process đã chết.

## Liên quan

- [`DOCKER_SETUP.md`](DOCKER_SETUP.md) — setup Docker theo môi trường.
- [`DEPLOY-VPS-DEV.md`](DEPLOY-VPS-DEV.md) — OS-level setup (UFW, fail2ban, auditd, Cloudflare Tunnel).
- [`SECRETS_QUICKSTART.md`](SECRETS_QUICKSTART.md) — generate + paste secrets.
- [`ENV.md`](ENV.md) — bảng biến môi trường đầy đủ.
