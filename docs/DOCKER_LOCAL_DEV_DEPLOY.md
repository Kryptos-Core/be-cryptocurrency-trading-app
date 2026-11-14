# Docker Local Development — Deploy, Migration & Seed

> **Last reviewed: 2026-11-11** — verified end-to-end trên Windows + Docker Desktop 29.9.3.
>
> Tài liệu này gói gọn toàn bộ vòng đời **deploy Docker ở môi trường development local**:
> bật stack → **generate SQL từ entity/schema bằng Drizzle** → **apply migration vào DB**
> → **seed dữ liệu**.
>
> Đọc kèm: [`DOCKER_SETUP.md`](./DOCKER_SETUP.md) (tổng quan compose, staging) ·
> [`DRIZZLE_MIGRATION.md`](./DRIZZLE_MIGRATION.md) (kiến trúc Drizzle) ·
> [`../src/seed/README.md`](../src/seed/README.md) (chi tiết script seed)

## Mục lục

1. [Kiến trúc tổng thể](#1-kiến-trúc-tổng-thể)
2. [Prerequisite](#2-prerequisite)
3. [Deploy Docker local development](#3-deploy-docker-local-development)
4. [Sinh migration file từ Drizzle (entity → SQL)](#4-sinh-migration-file-từ-drizzle-entity--sql)
5. [Apply migration file vào database](#5-apply-migration-file-vào-database)
6. [Seed dữ liệu](#6-seed-dữ-liệu)
7. [Reset toàn bộ database](#7-reset-toàn-bộ-database)
8. [Command reference](#8-command-reference)
9. [Verification](#9-verification)
10. [Troubleshooting](#10-troubleshooting)

---

## 1. Kiến trúc tổng thể

### 1.1 Ba lớp config (đừng nhầm)

| File | Vai trò | Ai đọc |
|------|---------|---------|
| `docker/.env.fresh.development` | **Compose interpolation**: project name, published ports, credentials của infra | `docker compose` |
| `.env.development` (repo root) | **Config của app**: `NODE_ENV`, `CORE_DB_*`, `REDIS_*`, secrets | App container qua `env_file:`; script CLI qua `loadEnvFilesForCli()` |
| `src/seed/data/users.json` | Dữ liệu seed users (plaintext, hash bcrypt lúc seed) | `run-seed.ts` |

> ⚠️ **Không có** file `.env` chung. Mỗi môi trường có đúng một cặp compose + env.

### 1.2 Khác biệt hostname: host vs container

Đây là nguồn nhầm lẫn phổ biến nhất:

| Nơi chạy | `CORE_DB_HOST` | `CORE_DB_PORT` | Ghi chú |
|-----------|----------------|----------------|---------|
| App **native trên host** (`npm run dev`) | `127.0.0.1` | `15432` | Port do compose publish ra host |
| App **trong container** | `postgres` | `5432` | Service name trong compose network |

`docker/docker-compose.app.yml` xử lý sự khác biệt này bằng block `environment:` —
override **chỉ** các biến host-specific, không cần file env riêng cho container.

### 1.3 Sơ đồ luồng dữ liệu

```
┌──────────────────────────────────────────────────────────────┐
│  Host (Windows)                                              │
│                                                              │
│  src/db/schema/*.ts  ──drizzle-kit generate──►  drizzle/     │
│                                          0002_xxx.sql        │
│                                          meta/_journal.json  │
│                                          meta/0002_snapshot  │
│                                                              │
│  .env.development ──┬──► npm run db:migrate  (ts-node)      │
│                      │         │                             │
│                      │         └──► 127.0.0.1:15432 ─────────┼──┐
│                      │                                     │  │
│                      └──► npm run db:seed      (ts-node)    │  │
│  docker/.env.fresh.development                             │  │
└────────────────────────────────────────────────────────────┼──┘
                                                                 │
┌────────────────────────────────────────────────────────────┼──┐
│  Docker network: kryptos-core-dev-network                │  │
│                                                        ▼  ▼
│  ┌──────────────┐   ┌──────────────┐   ┌──────────────┐      │
│  │   postgres   │   │    redis     │   │     app      │      │
│  │ :5432        │◄──│ :6379        │◄──│ :3000        │      │
│  │ (vol: pgdata)│   │ (vol: redis) │   │ (dist/)      │      │
│  └──────────────┘   └──────────────┘   └──────────────┘      │
│         ▲                                                 │
│         │ 127.0.0.1:15432 (published)                      │
└─────────────────────────────────────────────────────────────┘
```

---

## 2. Prerequisite

| Công cụ | Phiên bản | Ghi chú |
|---------|-----------|---------|
| Docker Desktop | 29.9.3 (đã verify) | Bật WSL2 backend |
| Node.js | ≥ 24.15.0 (`engines`) | `.nvmrc` trong repo |
| npm | 12.x | Dockerfile cài `npm@12.0.2` |

### 2.1 Chuẩn bị file env (chỉ làm lần đầu)

```bash
cd be-cryptocurrency-trading-app

# Env cho compose interpolation (infra credentials, ports)
cp docker/.env.fresh.development.example docker/.env.fresh.development

# Env cho app config
cp .env.development.example .env.development
```

Các secret trong `.env.development` phải được điền thật — xem
[`SECRETS_QUICKSTART.md`](./SECRETS_QUICKSTART.md). Nếu để trống, container sẽ
restart liên tục (exit code 1).

### 2.2 Chuẩn bị Firebase service account

```bash
# File này được MOUNT (không bake) vào container tại /app/firebase-service-account.json
# Container chạy user `nestjs` (uid 1001) → cần quyền đọc
chmod 644 firebase-service-account.json
```

Không có file này app **vẫn boot** nhưng Firebase Admin SDK sẽ không hoạt động.

### 2.3 Kiểm tra trước khi deploy

```bash
# Compose config resolve được (không thiếu biến bắt buộc)
npm run docker:config
```

---

## 3. Deploy Docker local development

### 3.1 Bật infrastructure (Postgres + Redis)

```bash
npm run docker:infra:up
```

Hoặc trực tiếp:

```bash
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.infrastructure.yml up -d
```

Chờ tới khi cả hai container báo `healthy`:

```bash
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
# NAMES                         STATUS                    PORTS
# kryptos-core-dev-postgres-1   Up 15 seconds (healthy)   127.0.0.1:15432->5432/tcp
# kryptos-core-dev-redis-1      Up 15 seconds (healthy)   127.0.0.1:16379->6379/tcp
```

> Healthcheck Postgres: `pg_isready -U ${CORE_DB_USERNAME} -d ${CORE_DB_NAME}`
> — lần đầu image phải pull mất vài phút.

### 3.2 Bật optional profiles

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

### 3.3 Bật full stack (infrastructure + app)

```bash
# Dùng image đã build sẵn
npm run docker:up

# Build lại image rồi bật (sau khi đổi code)
npm run docker:up:build
```

> **Build image mất ~5 phút** lần đầu (npm ci + nest build + tsc-alias).
> Các lần sau có cache layer nên nhanh hơn.

### 3.4 Quy trình chuẩn sau khi đổi code

```bash
# 1. Sửa schema/entity trong src/db/schema/
# 2. Sinh migration
npm run db:generate

# 3. Rebuild image + restart
npm run docker:up:build

# 4. Apply migration (container-side, xem §5)
npm run docker:migrate
```

### 3.5 Smoke test

```bash
# 1. Health (lightweight — luôn 200 khi app boot)
curl -fsS http://127.0.0.1:8081/api/v1/health/ready
# Expect: {"success":true,"data":{"ok":true,...}}

# 2. Swagger UI (chỉ bật khi NODE_ENV !== production)
open http://127.0.0.1:8081/api/docs

# 3. Env audit
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.app.yml exec app npm run audit:config
# Expect: exit 0
```

### 3.6 Ports reference (development)

| Service | Host port | Container port |
|---------|-----------|----------------|
| App (NestJS) | `8081` | `3000` |
| Postgres | `15432` | `5432` |
| Redis | `16379` | `6379` |
| Kafka | `29092` | `29092` |
| ClickHouse HTTP | `8123` | `8123` |
| ClickHouse TCP | `9000` | `9000` |
| TimescaleDB | `5433` | `5432` |

### 3.7 Tắt / dọn dẹp

```bash
# Tắt containers, GIỮ volumes
npm run docker:down

# Tắt + XOÁ volumes (reset hoàn toàn DB/Redis — MẤT DATA)
npm run docker:down:volumes
npm run docker:infra:down:volumes
```

---

## 4. Sinh migration file từ Drizzle (entity → SQL)

### 4.1 Nguyên tắc nguồn sự thật

Trong dự án này **không còn entity class** (đã bỏ TypeORM). Nguồn sự thật cho schema
là các file Drizzle trong `src/db/schema/`:

```
src/db/schema/
├── index.ts          ← barrel export, được drizzle.config.ts trỏ tới
├── users.ts
├── wallets.ts
├── orders.ts
├── markets.ts
├── currencies.ts
├── deposits.ts
├── treasury.ts
├── blockchain.ts
├── outbox.ts
├── notifications.ts
├── read-models.ts
├── config.ts
├── ai-assistant.ts
└── enums.ts          ← 32 Postgres enum types
```

`drizzle.config.ts` khai báo:

```ts
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './drizzle',
  dbCredentials: {
    url: `postgresql://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${host}:${port}/${database}`,
  },
  verbose: true,
  strict: true,
});
```

`loadEnvFilesForCli()` được gọi ở đầu file để `drizzle-kit` đọc được `CORE_DB_*`
từ `.env.development` (fallback `DB_*`).

> `dbCredentials.url` chỉ dùng cho `studio`/`push`/`pull`. Lệnh `generate` **không**
> cần kết nối DB — nó chỉ diff schema TypeScript với snapshot trong `drizzle/meta/`.

### 4.2 Workflow sinh migration

```bash
# 1. Sửa schema trong src/db/schema/
#    Ví dụ thêm cột:
#      export const users = pgTable('users', {
#        ...
#        displayName: text('display_name'),
#      });

# 2. Sinh SQL + snapshot
npm run db:generate
```

Output:

```
1 tables
users 12 columns 3 indexes 2 fks

[✓] Your SQL migration file ➜ drizzle\0002_xxx.sql 🚀
```

### 4.3 File được sinh ra

Mỗi lần `generate` tạo ra **3 loại artifact** trong `drizzle/`:

| Artifact | Vai trò |
|----------|---------|
| `drizzle/0002_<random-name>.sql` | SQL migration — nội dung apply vào DB |
| `drizzle/meta/0002_snapshot.json` | Snapshot schema sau khi migration — dùng để diff lần generate tiếp theo |
| `drizzle/meta/_journal.json` | Danh sách migration đã sinh (thứ tự + timestamp + tag) |

Ví dụ `drizzle/meta/_journal.json`:

```json
{
  "version": "7",
  "dialect": "postgresql",
  "entries": [
    { "idx": 0, "version": "7", "when": 1794394696644, "tag": "0000_baseline", "breakpoints": true },
    { "idx": 1, "version": "7", "when": 1794398418788, "tag": "0001_happy_black_tarantula", "breakpoints": true }
  ]
}
```

> ⚠️ **`_journal.json` là file quan trọng** — runner dùng nó để biết migration nào
> chưa apply. Không được xoá hay sửa tay.

### 4.4 Options của `drizzle-kit generate`

```bash
npx drizzle-kit generate --help
```

| Flag | Ý nghĩa |
|------|---------|
| `--name <tên>` | Đặt tên file migration (mặc định là tên random kiểu `happy_black_tarantula`) |
| `--schema <path>` | Override schema path (dùng khi test isolated) |
| `--out <path>` | Override output folder |
| `--dialect <dialect>` | `postgresql` \| `mysql` \| `sqlite` \| … |
| `--custom` | Tạo file migration rỗng để tự viết SQL |
| `--breakpoints` | Chuẩn bị statement với breakpoint (dùng cho `drizzle-kit` breakpoints) |
| `--prefix <prefix>` | Prefix tên file: `index` (mặc định) \| `timestamp` \| `supabase` \| `unix` \| `none` |

### 4.5 Đặt tên migration có ý nghĩa

```bash
# Thay vì tên random
npx drizzle-kit generate --name add_user_display_name
```

### 4.6 Review SQL trước khi apply

**Luôn đọc file SQL sinh ra trước khi apply.** Drizzle không tự hiểu ý định nghiệp vụ:

```bash
# Liệt kê file mới nhất
ls -t drizzle/*.sql | head -1

# Xem nội dung
cat drizzle/0002_add_user_display_name.sql
```

```sql
-- Ví dụ output
ALTER TABLE "users" ADD COLUMN "display_name" text;
```

### 4.7 Thao tác nâng cao

```bash
# Inspect schema trực quan (cần kết nối DB)
npm run db:studio

# Generate file migration rỗng để viết SQL tay (vd: thêm trigger, RLS policy)
npx drizzle-kit generate --custom --name add_rls_policies
```

> ⚠️ `drizzle-kit studio` cần DB reachable. Ở development, Postgres publish ra
> `127.0.0.1:15432` nên vẫn dùng được.

---

## 5. Apply migration file vào database

### 5.1 Cơ chế tracking

Drizzle lưu lịch sử migration trong bảng `drizzle.__drizzle_migrations` (schema
`drizzle`, **không phải** `public`):

```sql
SELECT id, hash FROM drizzle.__drizzle_migrations ORDER BY id;
```

| id | hash |
|----|------|
| 1 | `af069348edca3a4e9fcedafa2db6f79d84705a06c2d5759d249daaba757ae8b2` |
| 2 | `59cc7a3320355a4c572aacce00bc1eb82202dddf52e7280402ffcb8ca302ca13` |

Runner (`src/seed/run-migrations.ts`) đọc hash trước/sau để báo chính xác
migration nào vừa được apply.

### 5.2 Ba cách apply

#### Cách A — Từ host (khuyến nghị cho development)

```bash
npm run db:migrate
```

- Dùng `ts-node` + `tsconfig-paths/register` → chạy trực tiếp `src/seed/run-migrations.ts`
- Kết nối tới `127.0.0.1:15432` (Postgres trong container, publish ra host)
- Đọc `.env.development` qua `loadEnvFilesForCli()`

Output khi thành công:

```
=============================[ Migration Run ]=============================
  Driver    : postgres
  Host      : 127.0.0.1
  Port      : 15432
  Database  : crypto_trading_platform
  Username  : crypto_user
========================================================================

[+] Pool connected

[OK] 2 migration(s) executed successfully:
     - af069348edca3a4e9fcedafa2db6f79d84705a06c2d5759d249daaba757ae8b2
     - 59cc7a3320355a4c572aacce00bc1eb82202dddf52e7280402ffcb8ca302ca13

[+] Pool closed. Done.
```

Khi không có migration mới:

```
[=] No pending migrations.
```

#### Cách B — Từ trong container

```bash
npm run docker:migrate
```

- Chạy `node dist/seed/run-migrations.js` trong container `app`
- Kết nối tới `postgres:5432` (service name trong compose network)
- Dùng `NODE_ENV=development` để nạp `.env.development`

> **Yêu cầu:** image phải chứa thư mục `drizzle/`. Dockerfile đã `COPY drizzle ./drizzle`
> để runner resolve `path.resolve(__dirname, '../../drizzle')` → `/app/drizzle`.

#### Cách C — SQL thủ công (khi cần kiểm soát chặt)

```bash
# Xem SQL trước
cat drizzle/0002_xxx.sql

# Apply trực tiếp
docker exec -i kryptos-core-dev-postgres-1 \
  psql -U crypto_user -d crypto_trading_platform < drizzle/0002_xxx.sql
```

> ⚠️ Cách C **không** ghi vào `drizzle.__drizzle_migrations` → runner sẽ tưởng
> migration chưa apply và thử apply lại. Chỉ dùng khi debug, và phải insert
> hash vào bảng tracking bằng tay.

### 5.3 Script reference

| Script | Môi trường | Chạy ở đâu | Cơ chế |
|--------|-----------|-----------|--------|
| `db:migrate` | development | Host | `ts-node src/seed/run-migrations.ts` |
| `db:migrate:development` | development | Container | `node dist/seed/run-migrations.js` |
| `db:migrate:staging` | staging | Container | `node dist/seed/run-migrations.js` |

### 5.4 Cơ chế "no pending migrations"

Runner so sánh hash trong `drizzle.__drizzle_migrations` với hash của các file
trong `drizzle/`. Migration đã có hash trong DB → bỏ qua. File mới → apply.

Lịch sử migration được tính **theo thứ tự trong `_journal.json`**, không theo
timestamp tên file.

---

## 6. Seed dữ liệu

### 6.1 Script seed làm gì

`src/seed/run-seed.ts` thực hiện 2 việc:

1. **Xoá dữ liệu user-related** (TRUNCATE ... RESTART IDENTITY CASCADE):
   `wallet_ledger`, `wallets`, `orders`, `trades`, `deposits`, `withdrawals`,
   `users`, `transaction_wallets` + các bảng legacy tuỳ chọn (`price_alerts`,
   `user_sessions`)
2. **Insert lại users** từ file JSON, hash password bằng **bcrypt (12 rounds)**

> **Cảnh báo:** seed là **destructive** với dữ liệu user. Không chạy trên DB có dữ liệu thật.

### 6.2 File seed users

Nguồn: `src/seed/data/users.json` (plaintext JSON, **đã commit** vào repo).

**Thứ tự resolve** (`resolveSeedUsersJsonPath()`):

1. `SEED_USERS_JSON` env var → đường dẫn tuỳ chỉnh, **phải tồn tại** (không có → throw error rõ ràng)
2. `src/seed/data/users.json` — dữ liệu seed chính
3. `src/seed/data/users.json.example` — fallback template

Format mỗi entry:

```json
{
  "email": "admin@example.com",
  "password": "ChangeMeAdmin!",
  "first_name": "Admin",
  "last_name": "User",
  "status": "ACTIVE",
  "role": "ADMIN"
}
```

| Field | Bắt buộc | Giá trị hợp lệ |
|-------|-----------|-----------------|
| `email` | ✅ | email hợp lệ, unique |
| `password` | ✅ | plaintext (được hash lúc seed) |
| `role` | ✅ | `ADMIN` \| `TRADER` \| `RISK_OFFICER` \| `SUPPORT_AGENT` \| `MARKET_MAKER` \| `FINANCE_MANAGER` |
| `status` | ⬜ | `ACTIVE` \| `BANNED` \| `PENDING` |
| `first_name` / `last_name` | ⬜ | string |

UUID `user_id` do seed sinh lúc chạy (`newUuid()`), không khai báo trong file.

### 6.3 Tài khoản seed mặc định

| Email | Password | Role |
|-------|----------|------|
| `hsondz1910@gmail.com` | `ChangeMeAdmin!` | `ADMIN` |
| `hoangsondz1910@gmail.com` | `ChangeMeTrader!` | `TRADER` |
| `trader2@example.com` | `ChangeMeTrader!` | `TRADER` |
| `maxnoah901@gmail.com` | `ChangeMeRisk!` | `RISK_OFFICER` |
| `support@example.com` | `ChangeMeSupport!` | `SUPPORT_AGENT` |
| `maker@example.com` | `ChangeMeMaker!` | `MARKET_MAKER` |
| `paperclip.health.dev@gmail.com` | `ChangeMeFinance!` | `FINANCE_MANAGER` |

> Password này chỉ dùng cho local dev. **Không dùng password thật** trong file commit.

### 6.4 Chạy seed

#### Từ host

```bash
npm run db:seed:development
```

Output:

```
🗑️  Clearing user-related data (wallet_ledger, wallets, orders, trades, deposits, withdrawals, users, plus optional legacy tables)...
✅ Cleared.
📄 Seed users file: D:\...\be-cryptocurrency-trading-app\src\seed\data\users.json
📥 Seeding 7 users...
✅ Users seeded.

🎉 Seed done. Users imported.
   Currencies & market pairs will sync automatically from Binance on backend startup if catalog is empty.
   Login e.g. hsondz1910@gmail.com / (password from your seed file)
```

#### Từ trong container

```bash
npm run docker:seed
```

Container dùng `SEED_USERS_JSON=/app/seed/users.json` (mount read-only từ host):

```
📄 Seed users file: /app/seed/users.json
📥 Seeding 7 users...
✅ Users seeded.
```

#### Staging / production

```bash
npm run docker:staging:seed
```

Xem thêm [`SEED-USERS-PROD.md`](./SEED-USERS-PROD.md) cho production.

### 6.5 Dữ liệu KHÔNG nằm trong file seed

| Dữ liệu | Nguồn | Khi nào |
|----------|-------|---------|
| Currencies | Binance API | Auto-sync lúc backend boot (nếu catalog rỗng) |
| Market pairs | Binance API | Auto-sync lúc backend boot (nếu catalog rỗng) |
| Transaction wallets | `TransactionWalletService.onModuleInit()` | Private key sinh mới lần đầu |

> **Fail-fast:** nếu sync Binance thất bại khi catalog đang rỗng, process có thể
> thoát sớm. Kiểm tra log + biến `BINANCE_TESTNET_*` nếu app không boot.

### 6.6 Script reference

| Script | Môi trường | Chạy ở đâu | Cơ chế |
|--------|-----------|-----------|--------|
| `db:seed:development` | development | Host | `ts-node src/seed/run-seed.ts` |
| `db:seed:container` | development | Container | `node dist/seed/run-seed.js` |
| `db:seed:staging` | staging | Container | `node dist/seed/run-seed.js` |

---

## 7. Reset toàn bộ database

### 7.1 Ba bước

```bash
npm run db:clean     # 1. Drop schema (tables + enum types) + clear migration history
npm run db:migrate   # 2. Apply lại baseline + tất cả migration
npm run db:seed      # 3. Seed users
```

Hoặc gộp: `npm run db:reset` (= clean + migrate + `db:seed:development`).

### 7.2 `db:clean` làm gì

`src/seed/run-db-clean.ts` **drop toàn bộ schema `public`** rồi recreate:

```
🗑️  Dropping 41 table(s) and 32 enum type(s) in "crypto_trading_platform"...
✅ Schema dropped and recreated (tables + enum types removed).
✅ Drizzle migration history cleared.
```

**Vì sao DROP SCHEMA chứ không TRUNCATE?** Vì `CREATE TYPE ... AS ENUM` trong
baseline migration sẽ fail với `type already exists` nếu enum type còn sót lại.
`DROP SCHEMA public CASCADE` xoá cả 32 enum type cùng lúc.

### 7.3 Guard an toàn

```bash
# Blocked khi NODE_ENV=production|staging
$ npm run db:clean
Refusing to clean DB: NODE_ENV=staging. Set ALLOW_DB_CLEAN=true if you really intend to wipe this database.
```

```bash
# Override (chỉ khi thực sự muốn wipe)
ALLOW_DB_CLEAN=true npm run db:clean
```

### 7.4 Reset trong container

```bash
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.app.yml exec -T app node dist/seed/run-db-clean.js

npm run docker:migrate
npm run docker:seed
```

---

## 8. Command reference

### 8.1 Docker lifecycle (development)

```bash
npm run docker:infra:up           # Chỉ Postgres + Redis
npm run docker:infra:up:all       # + Kafka + ClickHouse + Timescale
npm run docker:infra:down         # Tắt infra (giữ volumes)
npm run docker:infra:down:volumes # Tắt infra + xoá volumes
npm run docker:up                 # Full stack (infra + app)
npm run docker:up:build           # Full stack + rebuild image
npm run docker:down               # Tắt full stack (giữ volumes)
npm run docker:down:volumes       # Tắt + xoá volumes
npm run docker:logs               # Logs realtime (tất cả services)
npm run docker:config             # Dump resolved compose config
```

### 8.2 Database

```bash
npm run db:generate          # Sinh migration SQL + snapshot từ src/db/schema/
npm run db:migrate           # Apply migration (từ host)
npm run db:migrate:development  # Apply migration (trong container)
npm run db:seed:development  # Seed users (từ host)
npm run db:seed:container    # Seed users (trong container)
npm run db:clean             # Drop schema + clear migration history
npm run db:reset             # clean + migrate + seed
npm run db:studio            # Drizzle Studio (inspect schema)
```

### 8.3 Docker + DB (tiện lợi)

```bash
npm run docker:migrate       # Apply migration trong container
npm run docker:seed          # Seed trong container
```

### 8.4 Inspect DB

```bash
# Liệt kê bảng
docker exec kryptos-core-dev-postgres-1 \
  psql -U crypto_user -d crypto_trading_platform -c "\dt"

# Liệt kê enum types
docker exec kryptos-core-dev-postgres-1 \
  psql -U crypto_user -d crypto_trading_platform -c "\dT"

# Lịch sử migration
docker exec kryptos-core-dev-postgres-1 \
  psql -U crypto_user -d crypto_trading_platform \
  -c "SELECT id, hash FROM drizzle.__drizzle_migrations ORDER BY id;"

# Đếm users
docker exec kryptos-core-dev-postgres-1 \
  psql -U crypto_user -d crypto_trading_platform -c "SELECT count(*) FROM users;"
```

---

## 9. Verification

Checklist verify sau khi deploy xong:

```bash
# 1. Containers healthy
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
# Expect: postgres (healthy), redis (healthy), app (healthy)

# 2. Schema đã đầy đủ
docker exec kryptos-core-dev-postgres-1 \
  psql -U crypto_user -d crypto_trading_platform \
  -c "SELECT count(*) AS tables FROM information_schema.tables WHERE table_schema='public';"
# Expect: 41

# 3. Migration history khớp số file .sql
docker exec kryptos-core-dev-postgres-1 \
  psql -U crypto_user -d crypto_trading_platform \
  -c "SELECT count(*) FROM drizzle.__drizzle_migrations;"
ls drizzle/*.sql | Measure-Object -Line
# Expect: 2 = 2

# 4. Users đã seed
docker exec kryptos-core-dev-postgres-1 \
  psql -U crypto_user -d crypto_trading_platform -c "SELECT count(*) FROM users;"
# Expect: 7

# 5. App health
curl -fsS http://127.0.0.1:8081/api/v1/health/ready
# Expect: 200

# 6. Login hoạt động
curl -sS -X POST http://127.0.0.1:8081/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"hsondz1910@gmail.com","password":"ChangeMeAdmin!"}'
# Expect: 200 + accessToken
```

**Kết quả verify thực tế (2026-11-11):**

| Kiểm tra | Kết quả |
|----------|---------|
| Containers | postgres ✅ healthy · redis ✅ healthy · app ✅ healthy |
| Số bảng trong `public` | 41 |
| Số enum type | 32 |
| Migration applied | 2 / 2 (`0000_baseline`, `0001_happy_black_tarantula`) |
| Users seeded | 7 |
| `GET /api/v1/health` | 200 `{"success":true,...}` |
| `POST /api/v1/auth/login` | 200 + accessToken |
| `GET /api/docs` (Swagger) | 200 |

---

## 10. Troubleshooting

### 10.1 App restart liên tục (exit code 1)

**Nguyên nhân:** env thiếu/sai → app validate fail lúc boot.

```bash
# Xem log
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.app.yml logs --tail=100 app

# Audit env
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.app.yml exec app npm run audit:config
```

### 10.2 `EACCES` khi đọc `firebase-service-account.json`

```bash
chmod 644 firebase-service-account.json
```

### 10.3 `Can't find meta/_journal.json file`

**Nguyên nhân:** image không chứa thư mục `drizzle/`.

```bash
# Kiểm tra
docker compose --env-file docker/.env.fresh.development \
  -f docker/docker-compose.app.yml exec app ls /app/drizzle

# Rebuild (Dockerfile đã COPY drizzle)
npm run docker:up:build
```

### 10.4 `type "xxx" already exists` khi chạy `db:migrate`

**Nguyên nhân:** enum type còn sót từ lần clean trước (chỉ truncate, không drop type).

```bash
# Fix: clean (drop schema CASCADE) rồi migrate lại
npm run db:clean
npm run db:migrate
```

### 10.5 `SEED_USERS_JSON points to "..." which does not exist`

**Nguyên nhân:** container mount `../src/seed/data/users.json` nhưng file không tồn tại trên host.

```bash
# Copy template
cp src/seed/data/users.json.example src/seed/data/users.json
```

### 10.6 Postgres không nhận password mới sau khi rotate

```bash
# Xoá volume để reset (MẤT DATA)
npm run docker:infra:down:volumes
npm run docker:infra:up
```

### 10.7 Port đã bị chiếm

```bash
# Kiểm tra port đang dùng
netstat -ano | findstr :15432

# Đổi port trong docker/.env.fresh.development (POSTGRES_HOST_PORT)
# → nhớ sửa cả CORE_DB_PORT trong .env.development cho app native
```

### 10.8 `db:studio` không kết nối được

```bash
# Postgres phải publish ra host (mặc định 15432)
docker port kryptos-core-dev-postgres-1
# Expect: 5432/tcp -> 127.0.0.1:15432
```

### 10.9 `/api/v1/health/ready` trả 500 nhưng `/api/v1/health` trả 200

`/health/ready` kiểm tra **tất cả** dependency (DB, Redis, outbox relay, read-model
reconciliation). `/health` chỉ kiểm tra app sống hay không.

Một nguyên nhân đã biết: query OHLCV reconciliation dùng placeholder không cast kiểu
(`EXTRACT(EPOCH FROM created_at) / $1`) → Postgres không infer được type param →
`Failed query`. Query chạy OK với literal, lỗi chỉ xảy ra khi bind bằng parameter.
Đây là vấn đề **của app code**, không liên quan tới deploy/migration.

---

## Phụ lục A — Cấu trúc `drizzle/`

```
drizzle/
├── 0000_baseline.sql          # Toàn bộ schema: 41 bảng + 32 enum
├── 0001_happy_black_tarantula.sql
└── meta/
    ├── _journal.json          # Manifest — THỨ TỰ apply
    ├── 0000_snapshot.json     # Schema snapshot (diff source)
    └── 0001_snapshot.json
```

## Phụ lục B — Biến env liên quan

| Biến | Ở đâu | Giá trị dev | Ý nghĩa |
|------|--------|-------------|---------|
| `CORE_DB_HOST` | `.env.development` | `127.0.0.1` | Host khi app chạy native |
| `CORE_DB_HOST` | compose `environment:` | `postgres` | Host khi app chạy trong container |
| `CORE_DB_PORT` | `.env.development` | `15432` | Port published ra host |
| `CORE_DB_PORT` | compose `environment:` | `5432` | Port nội bộ container |
| `CORE_DB_USERNAME` | cả 2 file | `crypto_user` | |
| `CORE_DB_PASSWORD` | cả 2 file | *(secret)* | |
| `CORE_DB_NAME` | cả 2 file | `crypto_trading_platform` | |
| `SEED_USERS_JSON` | `.env.development` | `src/seed/data/users.json` | Path tương đối tới repo root |
| `SEED_USERS_JSON` | compose `environment:` | `/app/seed/users.json` | Path trong container |
| `POSTGRES_HOST_PORT` | `docker/.env.fresh.development` | `15432` | Port publish |
| `APP_HOST_PORT` | `docker/.env.fresh.development` | `8081` | Port app publish |
| `ALLOW_DB_CLEAN` | (chỉ khi cần) | `true` | Bypass guard `db:clean` |

## Phụ lục C — Liên quan

- [`DOCKER_SETUP.md`](./DOCKER_SETUP.md) — tổng quan compose, staging/VPS, healthcheck
- [`DRIZZLE_MIGRATION.md`](./DRIZZLE_MIGRATION.md) — mapping entity → table, quy ước kiểu dữ liệu
- [`../src/seed/README.md`](../src/seed/README.md) — chi tiết script seed
- [`ENV.md`](./ENV.md) — bảng biến môi trường đầy đủ
- [`SECRETS_QUICKSTART.md`](./SECRETS_QUICKSTART.md) — generate + paste secrets
- [`onboarding/day-1-setup.md`](./onboarding/day-1-setup.md) — onboarding từ đầu
