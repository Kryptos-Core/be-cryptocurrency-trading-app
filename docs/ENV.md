# Biến môi trường (Environment Variables)

> **Last reviewed: 2026-11-07**
>
> Nguồn của sự thật:
> - Template: [`docker/.env.fresh.example`](../docker/.env.fresh.example) (Docker), [`.env.development.example`](../.env.development.example) (chạy ở host)
> - Schema validate lúc boot: [`src/config/env.validation.ts`](../src/config/env.validation.ts)
> - Chi tiết cách dùng từng nhóm: [`ENV_CONFIG_USAGE.md`](ENV_CONFIG_USAGE.md)

## File env nào dùng khi nào

| File | Dùng cho | Template | Gitignore |
|------|----------|----------|-----------|
| `docker/.env.fresh` | **Tất cả** Docker compose file (`docker-compose.*.yml`) | `docker/.env.fresh.example` | ✅ |
| `.env.development` | Chạy app trực tiếp ở host (`npm run dev`) | `.env.development.example` | ✅ |
| `.env.staging` | Chạy app ở host với `NODE_ENV=staging` | `.env.staging.example` | ✅ |

> **Quy tắc:** KHÔNG dùng `.env` chung cho compose. `docker/.env.fresh` là file env
> **duy nhất** mà compose đọc. Generate secrets theo [`SECRETS_QUICKSTART.md`](SECRETS_QUICKSTART.md).
> Env var được validate lúc boot bởi `src/config/env.validation.ts` (fail-fast).

## Core — bắt buộc

`env.validation.ts` **fail-fast** khi các biến sau thiếu (sau khi áp dụng fallback `DB_* → CORE_DB_*`):

| Biến | Bắt buộc | Mô tả | Ví dụ |
|------|----------|-------|-------|
| `CORE_DB_HOST` | Có | Host PostgreSQL source-of-truth | `postgres` (Docker) / `127.0.0.1` (host) |
| `CORE_DB_PORT` | Có | Port PostgreSQL | `5432` |
| `CORE_DB_USERNAME` | Có | User PostgreSQL | `kryptos_user` |
| `CORE_DB_PASSWORD` | Có | Password PostgreSQL | *(secret)* |
| `CORE_DB_NAME` | Có | Tên database | `kryptos_core_platform` |
| `JWT_SECRET` | Có | Khóa ký JWT — `openssl rand -base64 64` | *(secret)* |

Nếu `CORE_DB_*` thiếu nhưng `DB_*` có, hệ thống tự fallback sang `DB_*` (legacy).

## Core — tuỳ chọn (có default)

| Biến | Default | Mô tả |
|------|---------|-------|
| `NODE_ENV` | `development` | `development` \| `staging` \| `production` |
| `PORT` | `3000` | Port app listen (1–65535) |
| `APP_NAME` | `Cryptocurrency Trading API` | Tên app (email template + health payload) |
| `HOST` | `0.0.0.0` | Bind address |
| `CORE_DB_SOURCE` | `postgres` | Loại DB source |
| `CORE_DB_TYPE` | `postgres` | Driver type |
| `MARKET_READ_SOURCE` | `postgres` | `postgres` \| `redis` \| `timescale` |
| `CORS_ORIGIN` | `*` (dev) | Danh sách origin, phân tách bằng `,`. **Không dùng `*` ở production.** |
| `CORS_CREDENTIALS` | `true` | Cho phép cookie/credentials |
| `LOG_ENABLED` | `true` | Bật/tắt logging |
| `LOG_LEVEL` | `info` | `error` \| `warn` \| `info` \| `debug` \| `verbose` |
| `RATE_LIMIT_TTL` | `60` | TTL rate limit (giây) |
| `RATE_LIMIT_MAX` | `100` | Số request tối đa mỗi TTL |
| `BCRYPT_ROUNDS` | `10` | Cost factor hash password |
| `JWT_EXPIRATION` | `24h` | TTL access token |
| `JWT_REFRESH_SECRET` | — | Khóa refresh token (nên đặt khác `JWT_SECRET`) |
| `JWT_REFRESH_EXPIRATION` | `7d` | TTL refresh token |
| `TRADING_ENVIRONMENT` | `testnet` | `testnet` \| `mainnet` |
| `EXCHANGE_MODE` | `mock` | `binance` \| `mock` |
| `ONCHAIN_OPERATOR_MODE` | `production` | `sandbox` (testnet) \| `production` (mainnet) |

## Database (PostgreSQL / TimescaleDB / ClickHouse)

| Biến | Bắt buộc | Mô tả | Ví dụ |
|------|----------|-------|-------|
| `MARKET_TS_HOST` | Khi `MARKET_READ_SOURCE=timescale` | Host TimescaleDB | `timescaledb` / `127.0.0.1` |
| `MARKET_TS_PORT` | Như trên | Port TimescaleDB | `5433` (host dev) |
| `MARKET_TS_USERNAME` | Như trên | User TimescaleDB | `market_user` |
| `MARKET_TS_PASSWORD` | Như trên | Password TimescaleDB | *(secret)* |
| `MARKET_TS_DB` | Như trên | Tên DB market analytics | `market_analytics` |
| `MARKET_TS_ENABLED` | `false` | Bật DataSource TimescaleDB | `true` |
| `MARKET_TS_DRIVER` | `postgres` | Driver TypeORM cho Timescale | `postgres` |
| `MARKET_TS_TIMESCALE_ENABLED` | `false` | Bật extension timescale | `true` |
| `MARKET_TS_RETENTION_ENABLED` | `false` | Bật retention policy | `true` |
| `MARKET_TS_RETENTION_DAYS` | `30` | Số ngày giữ dữ liệu | `30` |
| `MARKET_TS_COMPRESSION_ENABLED` | `false` | Bật nén hypertable | `true` |
| `MARKET_TS_COMPRESS_AFTER_DAYS` | `7` | Nén sau N ngày | `7` |
| `ANALYTICS_ENABLED` | `false` | Bật ClickHouse analytics | `true` |
| `CLICKHOUSE_URL` | Như trên | ClickHouse HTTP endpoint | `http://clickhouse:8123` |
| `CLICKHOUSE_USER` | Như trên | User ClickHouse | `default` |
| `CLICKHOUSE_PASSWORD` | Như trên | Password ClickHouse | *(secret)* |
| `CLICKHOUSE_DB` | Như trên | Database ClickHouse | `default` |
| `TYPEORM_DEBUG_SQL` | — | Log SQL (bị bỏ qua ở `production`) | `true` |

## Redis

| Biến | Mặc định | Mô tả |
|------|----------|-------|
| `REDIS_HOST` | `localhost` | Host Redis (`redis` trong Docker) |
| `REDIS_PORT` | `6379` | Port Redis |
| `REDIS_PASSWORD` | — | Password Redis |
| `REDIS_DB` | `0` | Chỉ số DB (0–15) |
| `MATCHING_BOOK_FULL_REFRESH` | `false` | Reload order book từ DB mỗi lần match |

## Event Outbox

| Biến | Mặc định | Mô tả |
|------|----------|-------|
| `EVENT_OUTBOX_ENABLED` | `true` | Bật transactional outbox |
| `EVENT_SCHEMA_FORMAT` | `json` | Định dạng envelope event |
| `EVENT_PUBLISHER_DRIVER` | `noop` | `noop` \| `kafka` \| `redis` \| `bullmq` |
| `EVENT_OUTBOX_MAX_ATTEMPTS` | `5` | Số lần thử lại tối đa |
| `EVENT_OUTBOX_RETRY_BASE_MS` | `1000` | Backoff cơ sở (ms) |
| `EVENT_OUTBOX_DLQ_MAX_RETRIES` | `3` | Số lần retry DLQ tối đa |
| `EVENT_OUTBOX_DEAD_LETTER_RETRY_PER_FLUSH` | `3` | Override retry cap mỗi flush |
| `EVENT_OUTBOX_ALERT_MAX_DEAD_LETTER_ROWS` | `0` | Ngưỡng cảnh báo DLQ |
| `EVENT_OUTBOX_ALERT_MAX_OLDEST_UNPUBLISHED_AGE_SECONDS` | `300` | Ngưỡng tuổi event chưa publish |
| `EVENT_OUTBOX_ALERT_MAX_OLDEST_DEAD_LETTER_AGE_SECONDS` | `60` | Ngưỡng tuổi dead-letter |
| `EVENT_OUTBOX_ALERT_CRITICAL_MAX_DEAD_LETTER_ROWS` | `10` | Ngưỡng critical DLQ |
| `EVENT_OUTBOX_ALERT_CRITICAL_MAX_OLDEST_UNPUBLISHED_AGE_SECONDS` | `1800` | Ngưỡng critical tuổi event |
| `EVENT_OUTBOX_ALERT_CRITICAL_MAX_OLDEST_DEAD_LETTER_AGE_SECONDS` | `600` | Ngưỡng critical dead-letter |
| `EVENT_OUTBOX_ALERT_AUTOMATION_ENABLED` | `true` | Tự động cảnh báo |
| `EVENT_OUTBOX_ALERTS_CHANNEL` | `outbox:alerts` | Kênh cảnh báo |
| `READ_MARKETS_FROM_PROJECTION` | — | Đọc markets từ projection |
| `READ_MODEL_ONCHAIN_DEPOSITS` | — | Merge on-chain deposit từ read model |
| `MARKET_READ_MODEL_ALERT_MAX_LAG_SECONDS` | `300` | Ngưỡng lag read model |
| `MARKET_READ_MODEL_ALERT_CRITICAL_MAX_LAG_SECONDS` | `900` | Ngưỡng lag critical |

## Kafka

| Biến | Mặc định | Mô tả |
|------|----------|-------|
| `KAFKA_BROKERS` | — | Danh sách broker, phân tách `,` (VD: `kafka:9092`) |
| `KAFKA_CLIENT_ID` | — | Client ID producer |
| `KAFKA_TOPIC_PREFIX` | — | Prefix topic (`kryptos-core`) |
| `KAFKA_CONSUMERS_ENABLED` | `false` | Bật consumer từ Kafka (mặc định đọc từ DB) |
| `KAFKA_CONSUMER_GROUP_PREFIX` | `kryptos-core` | Prefix consumer group |
| `KAFKA_PRODUCER_IDEMPOTENT` | `true` | Producer idempotent + `acks=-1` |
| `KAFKA_PRODUCER_MAX_IN_FLIGHT` | `1` | Giữ ordering per partition |
| `KAFKA_PRODUCER_ACKS` | `-1` | `-1` \| `0` \| `1` (chỉ khi tắt idempotent) |
| `KAFKA_REQUEST_TIMEOUT_MS` | `30000` | Timeout request |
| `KAFKA_CONNECTION_TIMEOUT_MS` | `10000` | Timeout kết nối |
| `KAFKA_DLQ_TOPIC_ENABLED` | `true` | Bật DLQ topic |

## Exchange / Binance

| Biến | Mặc định | Mô tả |
|------|----------|-------|
| `BINANCE_TESTNET_ENABLED` | `false` | Bật Binance testnet |
| `BINANCE_TESTNET_API_KEY` | — | API key testnet |
| `BINANCE_TESTNET_API_SECRET` | — | API secret testnet |
| `BINANCE_TESTNET_BASE_URL` | `https://testnet.binancefutures.com` | Base URL testnet |
| `BINANCE_MAINNET_API_KEY` | — | API key mainnet |
| `BINANCE_MAINNET_API_SECRET` | — | API secret mainnet |
| `BINANCE_MAINNET_BASE_URL` | `https://fapi.binance.com` | Base URL mainnet |
| `MOCK_EXCHANGE_BALANCE` | `10000` | Balance giả (chỉ `EXCHANGE_MODE=mock`) |
| `MOCK_EXCHANGE_ORDER_STATUS_PRICE` | `50000` | Giá giả (chỉ `EXCHANGE_MODE=mock`) |
| `MM_DEFAULT_SPREAD_BPS` | — | Spread mặc định market maker (bps) |
| `MM_DEFAULT_SPREAD_ALERT_THRESHOLD_BPS` | — | Ngưỡng cảnh báo spread |
| `MM_DEFAULT_ORDER_AMOUNT` | — | Khối lượng order mặc định market maker |

## Blockchain / On-chain

| Biến | Mặc định | Mô tả |
|------|----------|-------|
| `ONCHAIN_OPERATOR_MODE` | `production` | `sandbox` \| `production` — phải khớp FE |
| `TRON_GRID_API_KEY` | — | API key TronGrid |
| `TRON_NILE_FULL_HOST` | auto (sandbox) | RPC Nile testnet — **bắt buộc khi sandbox** |
| `TRON_SHASTA_FULL_HOST` | — | RPC Shasta testnet |
| `SOLANA_DEVNET_URL` | auto (sandbox) | RPC Solana devnet — **bắt buộc khi sandbox** |
| `BSC_CHAPEL_RPC_URL` | auto (sandbox) | RPC BSC Chapel — **bắt buộc khi sandbox** |
| `TRON_MAINNET_FULL_HOST` | — | RPC Tron mainnet |
| `SOLANA_MAINNET_URL` | — | RPC Solana mainnet |
| `ETH_MAINNET_RPC_URL` / `ETH_SEPOLIA_RPC_URL` | — | RPC Ethereum mainnet/testnet |
| `ETH_MAINNET_CHAIN_ID` | — | Chain ID Ethereum mainnet |
| `BSC_MAINNET_RPC_URL` / `BSC_MAINNET_CHAIN_ID` | — | RPC BSC mainnet |
| `BLOCKCHAIN_ALLOW_TEST_SIGNATURE` | `false` | Cho phép test signature (**chỉ dev**) |
| `ALLOW_UI_TEST_SIGNATURE` | `false` | Cho phép đổi flag trên UI ở production (rủi ro cao) |
| `BLOCKCHAIN_WITHDRAW_AUTO_MAX` | `0` | Hạn mức rút tự động |
| `BLOCKCHAIN_WITHDRAW_AUTO_MAX_<CHAIN>` | — | Hạn mức rút tự động theo chain |
| `BLOCKCHAIN_WITHDRAW_<X>_SYMBOL` | `ETH`/`SOL`/`TRX`… | Symbol rút theo chain |
| `WALLET_ENCRYPTION_KEY` | — | AES-256 key cho ví — `openssl rand -hex 32` (64 hex chars) |
| `WALLET_SYNC_INTERVAL` | `30000` | Chu kỳ sync ví (ms) |
| `WALLET_RECONCILIATION_THRESHOLD` | `0.00000001` | Ngưỡng lệch cân bằng |

> **Lưu ý:** `ETH_HOT_WALLET_PRIVATE_KEY` / `TRON_HOT_WALLET_PRIVATE_KEY` đã bị **xoá**.
> Private key hot wallet giờ quản lý qua bảng `treasury_main_wallets` (DB) — tạo qua
> `POST /api/v1/treasury/main-wallets` (cần MFA + Risk Officer duyệt).

## Encryption keys

| Biến | Bắt buộc | Mô tả |
|------|----------|-------|
| `WALLET_ENCRYPTION_KEY` | Khi dùng ví | AES-256 — 64 hex chars |
| `SEED_DATA_ENCRYPTION_KEY` | Khi seed file `.enc` | AES-256 — 64 hex chars |
| `BINANCE_CREDENTIALS_ENCRYPTION_KEY` | Khi lưu Binance credential | AES-256 — 64 hex chars |

> 3 key này **phải khác nhau**. Generate: `openssl rand -hex 32`.

## PayOS (fiat deposit)

| Biến | Mặc định | Mô tả |
|------|----------|-------|
| `PAYOS_CLIENT_ID` | — | Client ID PayOS |
| `PAYOS_API_KEY` | — | API key PayOS |
| `PAYOS_CHECKSUM_KEY` | — | Checksum key PayOS |
| `PAYOS_RETURN_URL` | — | URL redirect khi thành công |
| `PAYOS_CANCEL_URL` | — | URL redirect khi huỷ |
| `PAYOS_DEPOSIT_CURRENCY_SYMBOL` | `USDT` | Crypto nhận về |
| `PAYOS_FIAT_SYMBOL` | `VND` | Fiat thu |
| `PAYOS_FIAT_TO_QUOTE_RATE` | `1` | Tỷ giá fiat → quote |
| `PAYOS_FX_SPREAD_BPS` | `0` | Spread FX (bps) |

> Credential PayOS có thể nằm trong `payment_method_configs` (DB) thay vì `.env`.
> `DepositsService` fallback về `PAYOS_*` khi không có config DB active.

## WalletConnect / Reown

| Biến | Mặc định | Mô tả |
|------|----------|-------|
| `REOWN_PROJECT_ID` | — | Reown Cloud project ID — **phải trùng FE** |
| `WALLETCONNECT_PROJECT_ID` | — | Legacy alias |
| `WALLETCONNECT_RELAY_URL` | — | Relay URL tùy chọn |
| `WALLETCONNECT_WEBHOOK_SECRET` | — | Secret xác thực relay webhook |

## Thanh toán / Email / Firebase

| Biến | Mặc định | Mô tả |
|------|----------|-------|
| `CLOUDINARY_CLOUD_NAME` | — | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | — | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | — | Cloudinary API secret |
| `CLOUDINARY_AVATAR_FOLDER` | `avatars` | Folder lưu avatar |
| `SMTP_HOST` | — | SMTP host (OTP 2FA) |
| `SMTP_PORT` | `587` | SMTP port |
| `SMTP_USER` | — | SMTP user |
| `SMTP_PASS` | — | SMTP password |
| `SMTP_FROM` | — | Địa chỉ gửi |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | — | Path tới service account JSON (mount read-only trong container) |

## Vilao AI (LLM)

| Biến | Mặc định | Mô tả |
|------|----------|-------|
| `VILAO_API_KEY` | — | PAT — bắt buộc nếu bật AI Assistant |
| `VILAO_BASE_URL` | `https://api.vilao.ai/v1` | Base URL API |
| `VILAO_DEFAULT_MODEL` | `ccf/claude-sonnet-5` | Model chính |
| `VILAO_FAST_MODEL` | `ccf/claude-haiku-4-5-20251001` | Model nhanh |
| `VILAO_EMBEDDING_MODEL` | `openai/text-embedding-3-small` | Model embedding |
| `VILAO_RATE_LIMIT_PER_USER_PER_MIN` | `20` | Rate limit mỗi user/phút |
| `VILAO_DAILY_TOKEN_BUDGET_PER_USER` | `100000` | Token budget/ngày mỗi user |

## GCP Secret Manager (tuỳ chọn)

| Biến | Bắt buộc | Mô tả |
|------|----------|-------|
| `USE_SECRET_MANAGER` | `false` | Bật load secret từ GCP Secret Manager |
| `GOOGLE_CLOUD_PROJECT` | Khi `USE_SECRET_MANAGER=true` | GCP project ID — **bắt buộc** |

## Seed

| Biến | Mặc định | Mô tả |
|------|----------|-------|
| `SEED_USERS_JSON` | — | Path tới file seed users (absolute hoặc relative cwd) |

Thứ tự nguồn seed: `SEED_USERS_JSON` → `src/seed/data/users.json.enc` (encrypted) →
`src/seed/data/users.json` → `src/seed/data/users.json.example`.

## Tương thích ngược (legacy)

`DB_HOST` · `DB_PORT` · `DB_USERNAME` · `DB_PASSWORD` · `DB_NAME` — fallback cho
`CORE_DB_*`. Nên dùng `CORE_DB_*` cho cấu hình mới.

## Audit runtime settings

```bash
npm run audit:config
```

Script này đọc whitelist `RUNTIME_SETTING_KEYS` từ
[`src/modules/system-config/runtime-settings.definitions.ts`](../src/modules/system-config/runtime-settings.definitions.ts)
rồi quét toàn bộ `src/` để tìm key **định nghĩa nhưng không được tham chiếu** (ứng viên
để xoá) và key **được tham chiếu nhưng không có trong whitelist** (thiếu định nghĩa).

> Đây là audit cho **runtime setting trong DB** (`system_configs`), không phải env var.
> Env var được validate lúc boot bởi `src/config/env.validation.ts`.

## Liên quan

- [`SECRETS_QUICKSTART.md`](SECRETS_QUICKSTART.md) — generate + paste secrets.
- [`ENV_CONFIG_USAGE.md`](ENV_CONFIG_USAGE.md) — chi tiết cách dùng từng nhóm.
- [`DOCKER_SETUP.md`](DOCKER_SETUP.md) — setup Docker theo môi trường.
