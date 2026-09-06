# Migration Checklist

> Last reviewed: 2026-09-07

Checklist cực ngắn để bring up production stack trên server mới theo trạng thái final đã harden.

## 0) Secret hygiene (BẮT BUỘC sau sự cố 2026-09-07)

> Tham chiếu: [`security/incidents/2026-09-07-secret-leak.md`](security/incidents/2026-09-07-secret-leak.md) và [`security/secret-rotation.md`](security/secret-rotation.md).

- Trước khi deploy, đảm bảo `.env.prod` KHÔNG nằm trong git history (đã purge bằng `git-filter-repo`).
- Tất cả secrets production phải đến từ GCP Secret Manager (`SECRET_MANAGER_PROJECT_ID`), inject qua `bootstrap-secrets.ts` + `secret-manager.module.ts`. Không bake env thẳng vào image.
- Sau khi bring-up, chạy `npm run audit:config` để verify env thực tế khớp với `env.validation.ts`.
- Verify `.gitignore` chứa `.env`, `.env.*`, `.env.prod` trước khi commit bất kỳ file config nào.

## 1) Vào repo

```bash
cd /home/ubuntu/be-cryptocurrency-trading-app
```

## 2) Chuẩn bị `.env.prod`

Đảm bảo ít nhất các biến sau có giá trị thật:
- `BIND_HOST=127.0.0.1`
- `KAFKA_EXTERNAL_BIND_HOST=0.0.0.0`
- `APP_HOST=0.0.0.0`
- `SECRET_MANAGER_PROJECT_ID=<GCP project>`
- toàn bộ DB/app secrets production khác (rotate mới hoàn toàn, không reuse từ dev)

## 3) Bring up baseline production stack

```bash
sudo docker-compose -f docker-compose.prod.yml --env-file .env.prod up -d
sudo docker-compose -f docker-compose.prod.yml --env-file .env.prod ps
```

## 4) Chạy migrations trước khi kết luận backend lỗi

```bash
sudo docker-compose -f docker-compose.prod.yml --env-file .env.prod run --rm app npm run db:migrate:prod
sudo docker-compose -f docker-compose.prod.yml --env-file .env.prod up -d app
```

## TypeORM `ALTER TYPE ... ADD VALUE`

Backend cấu hình `migrationsTransactionMode: 'each'` trong `src/config/data-source.ts`, trong khi PostgreSQL cấm `ALTER TYPE ... ADD VALUE` bên trong transaction. Với migration thêm enum value, dùng pattern trong `src/migrations/1700000002000-AddAuthSecurityCategoryToSystemConfigs.ts`: nếu `queryRunner.isTransactionActive` thì commit, chạy `ALTER TYPE` trên connection không có transaction, rồi `startTransaction()` lại. Migration mẫu thêm `auth_security` vào `system_configs_category_enum`; không sửa migration đã deploy.

## 5) (Removed) Bring up monitoring stack

_Moved 2026-09-06 — Prometheus/Grafana/Alertmanager stack đã được gỡ khỏi repo._

## 6) Nếu vừa đổi bind host / published ports, recreate service bị ảnh hưởng

Ví dụ với TimescaleDB + ClickHouse:

```bash
sudo docker-compose -f docker-compose.prod.yml --env-file .env.prod up -d --force-recreate timescaledb clickhouse
```

## 7) Verify health

```bash
curl -fsS http://127.0.0.1:3000/api/v1/health
```

## 8) Verify listening ports

```bash
ss -ltnp | grep -E ':(5432|5433|6379|8123|9000|9092|29092|3000)\b'
```

Expected:
- local-only: `5432`, `5433`, `6379`, `8123`, `9000`, `9092`
- public: `3000`, `29092`

## 9) Final sanity check

- Backend healthy tại `/api/v1/health`
- Bull Board UI healthy tại `/admin/queues` (nếu expose)
- Kafka split đúng: `9092` local / `29092` public
- DB + infra ports không public ra Internet
- Nếu Telegram alerts được bật: gửi test alert end-to-end
- `audit:config` pass (không thiếu env key, không có secret còn hardcode)

## 10) Outbox + Worker state (2026-09-07)

Sau khi migrations xong và app khởi động:

```bash
# Relay chạy 1 instance (Redis lock) — kiểm tra không có 2 instance cùng drain
docker logs crypto-app 2>&1 | grep -i 'outbox-relay'

# DLQ counter — nếu tăng liên tục, xem logs để biết bounded-retry policy
docker logs crypto-app 2>&1 | grep -i 'outbox.dlq'

# Redis pub/sub cho ledger/wallet updates — 1 subscriber per worker
docker logs crypto-app 2>&1 | grep -i 'pubsub'
```

Nếu relay không chạy → kiểm tra Redis lock `outbox:relay:lock` đang bị giữ bởi crashed instance: xóa key sau khi verify process đã chết.
