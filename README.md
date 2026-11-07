# Kryptos Core — Backend API

> Last reviewed: 2026-11-07 — verified against `package.json`, `docker/.env.fresh.development.example`, `docker/.env.fresh.staging.example`, `.env.development.example`, `src/modules/`, `docker/docker-compose.*.yml`.

API backend cho nền tảng giao dịch tiền mã hóa (**NestJS 11**). Base path: `/api/v1`.

## Tính năng chính

- Đăng ký / đăng nhập, JWT, phân quyền theo vai trò, 2FA qua email
- Thị trường, lệnh, khớp lệnh, ví nội bộ và đồng bộ sàn
- Nạp / rút (fiat qua PayOS, on-chain)
- Liên kết ví & WalletConnect
- Kho bạc (treasury), thông báo push, realtime WebSocket
- AI Help Desk (Vilao LLM), market maker, payment config, system config runtime

Kiến trúc chi tiết: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Yêu cầu

- **Node.js** `>=24.15.0` (xem `.nvmrc`)
- **PostgreSQL 16** + **Redis 7** (chạy qua Docker)

## Cài đặt và chạy

### 1. Infrastructure (Docker)

Xem chi tiết tại **[docs/DOCKER_SETUP.md](docs/DOCKER_SETUP.md)** — quick reference:

```bash
# Dev local
cp docker/.env.fresh.development.example docker/.env.fresh.development
# Staging (VPS riêng): cp docker/.env.fresh.staging.example docker/.env.fresh.staging
# Paste secrets theo docs/SECRETS_QUICKSTART.md
npm run docker:infra:up          # PostgreSQL + Redis
npm run deploy:staging:up        # (staging) full stack + build

# Dev local — chạy app ở host (không Docker), app listen ở port 3000
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.infrastructure.development.yml up -d
npm install && npm run db:migrate && npm run db:seed:development && npm run dev
```

Mọi file Docker nằm trong thư mục `docker/` (compose + Dockerfile + scripts), và
mỗi profile có file env riêng: `docker/.env.fresh.development` (dev) và
`docker/.env.fresh.staging` (staging). KHÔNG dùng `.env` chung. KISS +
zero-trust security baseline áp dụng cho MỌI container.

> **Port:** app chạy trong Docker ở host port `8081` (dev) / `8083` (staging).
> Chạy trực tiếp bằng `npm run dev` ở host thì app listen port `3000`.

### 2. Biến môi trường

Có hai lớp env:

| File | Dùng khi nào |
|------|--------------|
| `docker/.env.fresh.development` | **Docker compose dev** (`docker-compose.development.yml` + `docker-compose.infrastructure.development.yml`). Copy từ `docker/.env.fresh.development.example`. |
| `docker/.env.fresh.staging` | **Docker compose staging** (`docker-compose.staging.yml` + `docker-compose.infrastructure.staging.yml`). Copy từ `docker/.env.fresh.staging.example`. |
| `.env.development` | Chạy app **trực tiếp ở host** (`npm run dev`). Copy từ `.env.development.example`. |
| `.env.staging` | Chạy app **trực tiếp ở host** với `NODE_ENV=staging` (PM2 trên VPS). Copy từ `.env.staging.example`. |

**Không commit file chứa secret.** Generate secrets theo **[docs/SECRETS_QUICKSTART.md](docs/SECRETS_QUICKSTART.md)**.
Danh sách đầy đủ biến env: **[docs/ENV.md](docs/ENV.md)**.

> **Docker — profile selector vs runtime mode:** trong `docker/.env.fresh.*`,
> `COMPOSE_PROFILE_ENV` chọn file env cho compose, còn `COMPOSE_APP_RUNTIME_ENV`
> (`development` / `production`) set runtime mode của container. Compose **không**
> interpolate `NODE_ENV` từ shell (shell env có precedence cao hơn `--env-file` → dễ làm
> sai profile). Chi tiết: **[docs/ENV.md](docs/ENV.md)**.
>
> **Mọi biến compose interpolate đều có prefix `COMPOSE_`** (vd. `${COMPOSE_PORT}`,
> `${COMPOSE_CORE_DB_HOST}`) — vì shell env của host có precedence cao hơn `--env-file`,
> nên một biến "stray" trong shell sẽ âm thầm ghi đè giá trị trong env file. **Tên biến
> bên trong container không đổi** (`PORT`, `NODE_ENV`, `CORE_DB_HOST`, …) vì app đọc
> đúng tên đó qua `env_file:`. Bảng mapping đầy đủ 28 biến:
> **[docs/ENV.md](docs/ENV.md)**.

### 3. Cài đặt, migration, seed, chạy

```bash
npm install
npm run db:migrate            # TypeORM migrations (development)
npm run db:seed:development   # seed users (development)
npm run dev                   # nest start --watch với NODE_ENV=development
```

## Scripts quan trọng

<!-- AUTO-GENERATED:scripts — nguồn: package.json -->
| Script | Mô tả |
|--------|--------|
| `npm run dev` | Dev server (NODE_ENV=development, `nest start --watch`) |
| `npm run build` | Build production (`nest build` → `dist/`) |
| `npm run start:prod` | Production (`node dist/main`, NODE_ENV=production) |
| `npm run start:staging` | Staging (`nest start` không watch) |
| `npm run lint` / `lint:fix` | **Biome** (không còn ESLint/Prettier) |
| `npm run lint:boundaries` | Module boundary guard (`scripts/check-module-boundaries.mjs`) |
| `npm run lint:uow` | Direct `dataSource.transaction` guard (`scripts/check-uow-policy.mjs`) |
| `npm run lint:depcruise` / `lint:depcruise:graph` | Dependency-cruiser rule + HTML graph (`reports/depcruise-graph.html`) |
| `npm run lint:eda-ddd` | AST check EDA/DDD patterns (thêm `:verbose`, `:json`) |
| `npm run lint:all` | `lint` → `lint:boundaries` → `lint:depcruise` → `lint:eda-ddd` |
| `npm run audit:config` | Audit runtime settings (`system_configs`) — key định nghĩa nhưng không dùng / key dùng nhưng chưa định nghĩa |
| `npm run db:migrate` | TypeORM migrations (development) |
| `npm run db:migrate:staging` | TypeORM migrations (staging, chạy trong container) |
| `npm run db:seed:development` / `db:seed:staging` | Seed users |
| `npm run db:clean` | Truncate dữ liệu |
| `npm run db:reset` | `db:clean` → `db:migrate` → `db:seed` |
| `npm run seed:encrypt` / `seed:decrypt` / `seed:encrypt:dry` | AES-256-GCM cho `users.json.enc` |
| `npm run treasury:e2e` / `treasury:health` / `treasury:daily` | Treasury runbook (E2E + health check) |
| `npm run docker:infra:up` / `docker:infra:down` | Infrastructure compose (dev) |
| `npm run docker:infra:staging:up` / `:down` | Infrastructure compose (staging) |
| `npm run docker:infra:staging:up:kafka\|clickhouse\|timescale` | Bật profile tuỳ chọn |
| `npm run docker:infra:staging:up:all` | Bật cả 3 profile |
| `npm run deploy:staging:up` / `:down` | App container (staging) |
| `npm run deploy:staging:migrate` | Chạy migration trong container staging |
| `npm run deploy:staging:seed` | Chạy seed trong container staging |
| `npm run deploy:staging:full` | `deploy:staging:up` → `deploy:staging:migrate` |

> **Lưu ý:** repo hiện **không** có script `test`, `test:cov`, `format`,
> `db:migrate:revert`, `db:migrate:show`, `db:seed` (dùng `db:seed:development`),
> `db:migrate:prod`, hay `deploy:prod:*`. Tài liệu cũ có nhắc tới các script này —
> xem [docs/ENV_CONFIG_USAGE.md](docs/ENV_CONFIG_USAGE.md) và
> [docs/MIGRATION_CHECKLIST.md](docs/MIGRATION_CHECKLIST.md) đã được đồng bộ.
<!-- /AUTO-GENERATED:scripts -->

## Kiểm tra nhanh

| | URL |
|--|-----|
| API (chạy ở host) | http://127.0.0.1:3000/api/v1 |
| API (trong Docker dev) | http://127.0.0.1:8081/api/v1 |
| Health (liveness) | `/api/v1/health` |
| Health (readiness) | `/api/v1/health/ready` |
| Swagger | `/api/docs` (chỉ khi `NODE_ENV !== production`) |

## Seed accounts (dev)

Nguồn: `src/seed/data/users.json.example`. Đổi mật khẩu sau khi seed.

| Email | Mật khẩu | Vai trò |
|-------|----------|---------|
| hsondz1910@gmail.com | ChangeMeAdmin! | ADMIN |
| hoangsondz1910@gmail.com | ChangeMeTrader! | TRADER |
| trader2@example.com | ChangeMeTrader! | TRADER |
| maxnoah901@gmail.com | ChangeMeRisk! | RISK_OFFICER |
| support@example.com | ChangeMeSupport! | SUPPORT_AGENT |
| maker@example.com | ChangeMeMaker! | MARKET_MAKER |

## Ports mặc định

<!-- AUTO-GENERATED:ports — nguồn: docker/docker-compose.*.yml -->
| Service | Host port (dev) | Host port (staging) | Container port |
|---------|-----------------|---------------------|----------------|
| App (NestJS) | `8081` | `8083` | `3000` |
| PostgreSQL | `15432` | _không expose_ | `5432` |
| Redis | `16379` | _không expose_ | `6379` |
| Kafka (external) | `29092` | _không expose_ | `9092` |
| ClickHouse HTTP | `8123` | _không expose_ | `8123` |
| ClickHouse TCP | `9000` | _không expose_ | `9000` |
| TimescaleDB | `5433` | _không expose_ | `5432` |

> Chạy `npm run dev` ở host (không Docker) → app listen trực tiếp port `3000`.
<!-- /AUTO-GENERATED:ports -->
