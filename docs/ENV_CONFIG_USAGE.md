# Cấu hình môi trường - Cập nhật theo mã nguồn hiện tại

> Last reviewed: 2026-09-07 — verified against `.env.development.example`, `src/config/env.validation.ts`, `src/config/app.config.ts`, `src/modules/system-config/runtime-settings.definitions.ts`, `scripts/audit-config-keys.mjs`.
>
> **Bắt buộc**: Sau khi thêm biến mới vào `.env.*.example`, chạy `npm run audit:config` để xác minh biến đó đã có trong `EnvironmentVariables` + `envVarKeys` của `env.validation.ts`. Nếu không, biến sẽ bị `validate` loại và `ConfigService.get()` trả về `undefined` (đã gặp với `WALLETCONNECT_*` trước khi bổ sung, và `VILAO_*` ở lần seed đầu).

## Tổng quan

Backend sử dụng:
- `src/config/env.validation.ts` — `validateEnvironment`: chỉ các key khai báo trong class **`EnvironmentVariables`** và trong mảng **`envVarKeys`** mới đi vào object đã validate và được **`ConfigService.get()`** đọc từ file env. Thêm biến mới mà quên hai chỗ này → biến **không có hiệu lực**.
- `src/config/app.config.ts` — ánh xạ sang namespace `app` (đọc `process.env` sau bước validate).
- `src/config/load-env-files.ts` — quyết định file `.env` nào được load theo `NODE_ENV` (`nestEnvFilePaths()`):
  | `NODE_ENV` | File env |
  |---|---|
  | `development` (mặc định) | `.env.development` |
  | `staging` | `.env.staging` |
  | `production` | `.env.prod` (fallback `.env.production` nếu file cũ còn tồn tại) |
  | `test` | `.env.test` (fallback `.env.development`) |
- `src/config/bootstrap-secrets.ts` — tùy chọn load secret từ GCP Secret Manager khi `USE_SECRET_MANAGER=true`. Chạy **trước** `NestFactory.create()` trong `src/main.ts`, nạp tất cả secret vào `process.env` để `ConfigService.get()` đọc được (xem §Secret Manager bên dưới).

> Bảng biến môi trường đầy đủ (bắt buộc / tuỳ chọn / giá trị hợp lệ): [`ENV.md`](ENV.md).

Ứng dụng sẽ thất bại khi khởi động nếu có lỗi xác thực (validation).

## Thiết lập nhanh

```bash
cp .env.development.example .env.development
# staging: cp .env.staging.example .env.staging
# production: file `.env.prod` (không có file .example sẵn — copy từ .env.staging.example rồi điền)
# Docker dev: cp docker/.env.fresh.development.example docker/.env.fresh.development
# Docker staging: cp docker/.env.fresh.staging.example docker/.env.fresh.staging
```

Sau đó điền thông tin và chạy ứng dụng (đảm bảo `NODE_ENV` khớp file, hoặc dùng script npm đã set sẵn).

## Nhóm biến quan trọng

### Database nguồn (Postgres, Redis, TimescaleDB)

| Biến | Mô tả |
|---|---|
| `CORE_DB_SOURCE` | Source alias (luôn `postgres` cho runtime hiện tại). |
| `CORE_DB_TYPE` | `postgres` (driver PostgreSQL cho Drizzle). |
| `CORE_DB_HOST` / `CORE_DB_PORT` / `CORE_DB_USERNAME` / `CORE_DB_PASSWORD` / `CORE_DB_NAME` | PostgreSQL connection — **nguồn dữ liệu chính** (source of truth) cho orders, wallets, on-chain deposits, treasury, users. |
| `DB_HOST` / `DB_PORT` / `DB_USERNAME` / `DB_PASSWORD` / `DB_NAME` | Alias legacy — fallback cho PostgreSQL nếu `CORE_DB_*` chưa khai báo. |
| `MARKET_READ_SOURCE` | `postgres` (mặc định) \| `redis` \| `timescale` — chọn nguồn cho market read path. |
| `MARKET_TS_HOST` / `MARKET_TS_PORT` / `MARKET_TS_USERNAME` / `MARKET_TS_PASSWORD` / `MARKET_TS_DB` | TimescaleDB (Market read store, port 5433 theo `.env.development.example`). |
| `JWT_SECRET` / `JWT_EXPIRATION` | JWT signing key + TTL (mặc định `24h`). |

### Event outbox & Kafka (publisher driver)

| Biến | Mô tả |
|---|---|
| `EVENT_OUTBOX_ENABLED` | `true` / `false` — bật transaction outbox. |
| `EVENT_SCHEMA_FORMAT` | `json` (mặc định). |
| `EVENT_PUBLISHER_DRIVER` | `noop` (dev mặc định) \| `kafka` \| `redis` \| `bullmq`. |
| `EVENT_OUTBOX_MAX_ATTEMPTS` | Số lần retry tối đa (mặc định `5`). |
| `EVENT_OUTBOX_RETRY_BASE_MS` | Backoff cơ sở (mặc định `1000`). |
| `EVENT_OUTBOX_DLQ_MAX_RETRIES` | Bounded DLQ retry cap (mặc định `3`) — xem [`kafka-kraft.md`](kafka-kraft.md#9-idempotent-producer--bounded-dlq-retry). |
| `EVENT_OUTBOX_DEAD_LETTER_RETRY_PER_FLUSH` | Số dead-letter row tối đa reset trong 1 flush cycle (mặc định `5`). |
| `KAFKAJS_NO_PARTITIONER_WARNING` | Tắt warning kafkajs (tùy chọn). |
| `KAFKA_BROKERS` | Danh sách broker, ví dụ `localhost:29092` (dev) hoặc `kafka:9092` (production compose). |
| `KAFKA_CLIENT_ID` | Client id cho outbox publisher. |
| `KAFKA_TOPIC_PREFIX` | Tiền tố topic (mặc định `kryptos-core`). |
| `KAFKA_CLUSTER_ID` | Cluster id — generate một lần. |
| `KAFKA_DLQ_TOPIC_ENABLED` | Bật dead-letter topic (mirror runtime setting `kafka.dlq_topic_enabled`). |
| `KAFKA_CONSUMERS_ENABLED` | Bật consumer groups. |
| `KAFKA_CONSUMER_GROUP_PREFIX` | Tiền tố group, ví dụ `kryptos-core`. |
| `KAFKA_PRODUCER_IDEMPOTENT` | Mặc định `true`; producer idempotent + `acks=-1` (kafkajs force). |
| `KAFKA_PRODUCER_MAX_IN_FLIGHT` | Mặc định `1` (kafkajs cap ≤5 khi idempotent). |
| `KAFKA_REQUEST_TIMEOUT_MS` | Mặc định `30000`. |
| `KAFKA_CONNECTION_TIMEOUT_MS` | Mặc định `10000`. |

### Redis (cache, lock, pub/sub)

| Biến | Mô tả |
|---|---|
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` / `REDIS_DB` | Kết nối Redis — cache, lock khớp lệnh, pub/sub, lock relay outbox. Xem [REDIS_USAGE.md](REDIS_USAGE.md). |

### Read model / CQRS (feature flags)

| Biến | Mô tả |
|---|---|
| `READ_MARKETS_FROM_PROJECTION` | (Tùy chọn) `true` / `1` / `yes`: một số API list cặp đọc từ **`read_market_pairs`** khi filter đơn giản (`GetMarketPairQuery`). Mặc định tắt. Bật sau khi migration + relay đã đồng bộ — [ARCHITECTURE.md](ARCHITECTURE.md). |
| `READ_MODEL_ONCHAIN_DEPOSITS` | (Tùy chọn) `true` / `1` / `yes`: listing on-chain deposit user đọc **`read_onchain_deposits`** (merge với non-deposit từ `onchain_transactions`). Mặc định tắt. Bật sau migration `read_onchain_deposits` + relay — [ARCHITECTURE_FULL_ROLLOUT.md](ARCHITECTURE_FULL_ROLLOUT.md). |

### Matching engine (TS only)

Tất cả các biến `MATCHING_ENGINE`, `MATCHING_GO_CANARY_PAIRS`, `TICKER_SOURCE`,
`PUBLIC_WS_SOURCE`, `GO_AGGREGATOR_*`, `MATCHING_SHADOW_*`, `GO_ROLLOUT_*`,
`MARKET_AGGREGATOR_*`, `MATCHING_ENGINE_*`, `PUBLIC_WS_GATEWAY_*` đã được gỡ
cùng với Go services ngày 2026-09-06. Tham khảo lịch sử tại
[`archive/2026-09-06-GO_SERVICES_REMOVED/`](archive/2026-09-06-GO_SERVICES_REMOVED/README.md).

### Encryption keys

| Biến | Mô tả |
|---|---|
| `WALLET_ENCRYPTION_KEY` | 32 bytes hex (64 ký tự) — AES-256-GCM cho treasury / payment-config payloads. |
| `BINANCE_CREDENTIALS_ENCRYPTION_KEY` | 32 bytes hex — AES-256 cho per-user Binance API keys (lưu ở `user-binance-credentials`/FE `binance_trading`). |

### Email & Push

| Biến | Mô tả |
|---|---|
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | SMTP relay cho email (verification, security change requests, …). Mặc định `smtp.gmail.com:587`. |
| `EMAIL_VERIFICATION_REQUIRED` | Runtime boolean, mặc định `true` (secure by default). `false` bỏ qua email OTP cho đổi password/email, contact-email OTP và thêm/xóa ví. Có thể đặt bằng env; DB runtime setting trong category `AUTH_SECURITY` (`auth_security`) ghi đè fallback này. Chỉ ADMIN chỉnh tại **Payment Configuration → Platform → Auth & Security**; chi tiết API và migration: [ARCHITECTURE.md](ARCHITECTURE.md#email-verification-runtime-setting). |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | Đường dẫn tới Firebase Admin SDK service account JSON. Trong compose production nên đặt ngoài repo (xem §Secret Manager). |
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` / `CLOUDINARY_AVATAR_FOLDER` | Cloudinary cho avatar upload (`features.users.me.avatar`). Xem [PROFILE_AVATAR_SECURITY_REVIEW.md](PROFILE_AVATAR_SECURITY_REVIEW.md). |

### Vilao AI (LLM)

Module `ai-assistant` sử dụng Vilao AI (OpenAI-compatible API). Tất cả key dưới đây **phải** có trong `EnvironmentVariables` + `envVarKeys` của `env.validation.ts` (đã thêm 2026-09-07).

| Biến | Mô tả |
|---|---|
| `VILAO_API_KEY` | Personal Access Token (PAT) từ Vilao console (Account → PAT). Format `pat-xxx...`. **KHÔNG commit vào git** — đã có incident 2026-09-07. |
| `VILAO_BASE_URL` | Base URL, mặc định `https://api.vilao.ai/v1`. |
| `VILAO_DEFAULT_MODEL` | Model cho chat completion thường, mặc định `gx/gpt-5.4`. |
| `VILAO_FAST_MODEL` | Model cho classification / routing, mặc định `openai/gpt-4o-mini`. |
| `VILAO_EMBEDDING_MODEL` | Model cho embeddings (RAG), mặc định `openai/gpt-4o-mini`. |
| `VILAO_RATE_LIMIT_PER_USER_PER_MIN` | Per-user rate limit (req/min), mặc định `20`. Mirror runtime setting `ai_assistant.default_rate_per_min`. |
| `VILAO_DAILY_TOKEN_BUDGET_PER_USER` | Per-user per-day token budget, mặc định `100000`. Mirror runtime setting `ai_assistant.default_daily_budget`. |

Docs API Vilao: [`vilao.ai/VilaoLLM.md`](vilao.ai/VilaoLLM.md) + [`vilao.ai/VilaoPAT.md`](vilao.ai/VilaoPAT.md).

### Treasury E2E config

| Biến | Mô tả |
|---|---|
| `TREASURY_E2E_CONFIG_SOURCE` | `db` (mặc định) \| `env` — chọn nguồn cho runner `treasury:e2e`. DB ưu tiên ACTIVE config per env. |
| `TREASURY_E2E_CONFIG_ENV` | Env key cho runner (vd `testnet`, `staging`). Mặc định lấy theo `NODE_ENV`. |
| `TREASURY_E2E_ALLOW_SKIP` | `true` (dev) — nếu thiếu biến E2E thì bỏ qua, không báo lỗi. |
| `TREASURY_HEALTH_FAIL_ON_CRITICAL` | `false` (dev) — health check không fail trên critical alert. |
| `TREASURY_ALERT_STALE_MANUAL_MINUTES` | Ngưỡng stale manual approval, mặc định `15`. |
| `TREASURY_ALERT_STALE_CONFIRMING_MINUTES` | Ngưỡng stale CONFIRMING, mặc định `30`. |
| `TREASURY_ALERT_FAILED_WITHDRAWALS_24H` | Ngưỡng failed withdrawal 24h, mặc định `10`. |
| `TREASURY_RECONCILE_PAIR_LIMIT` | Số pair reconcile trong 1 health-check, mặc định `100`. |

Runbook: [`TREASURY_DAILY_RUNBOOK.md`](TREASURY_DAILY_RUNBOOK.md). Plan + deviation: [`TREASURY_E2E_CONFIG_DB_UI_PLAN.md`](TREASURY_E2E_CONFIG_DB_UI_PLAN.md).

### Secret Manager (GCP, optional)

| Biến | Mô tả |
|---|---|
| `USE_SECRET_MANAGER` | `true` / `false` (mặc định `false`). Bật thì app pull secret từ GCP Secret Manager thay vì đọc từ `.env` (xem `src/config/bootstrap-secrets.ts`). |
| `GOOGLE_CLOUD_PROJECT` | Project id GCP (vd `kryptos-core-418c7`). **Bắt buộc** khi `USE_SECRET_MANAGER=true` — app fail-fast nếu thiếu. |

> Tên biến thực tế trong code là `USE_SECRET_MANAGER` + `GOOGLE_CLOUD_PROJECT`
> (xem `src/config/bootstrap-secrets.ts` và `src/config/env.validation.ts`),
> **không phải** `SECRET_MANAGER_ENABLED` / `GCP_PROJECT_ID`.
> Danh sách secret nạp được khai báo trong `SECRET_NAMES` (một nguồn duy nhất) ở
> `src/config/bootstrap-secrets.ts` (không dùng biến `SECRET_MANAGER_KEYS`).
>
> **Cơ chế:** `bootstrapSecrets()` chạy trước `NestFactory.create()`, đọc (không load)
> file `.env.<NODE_ENV>` để lấy `USE_SECRET_MANAGER` / `GOOGLE_CLOUD_PROJECT`.
> Vì vậy cờ này có hiệu lực **cả khi đặt trong file `.env.<NODE_ENV>`** (native dev)
> lẫn khi truyền qua process environment (Docker `env_file:`).
>
> **Thứ tự ưu tiên:** process environment (Docker `env_file:`) > `.env.<NODE_ENV>` > mặc định.
> File env **không** được ghi đè vào `process.env` — giá trị thật từ container luôn thắng.
>
> **Fail-fast:** nếu `USE_SECRET_MANAGER=true` mà thiếu `GOOGLE_CLOUD_PROJECT`, hoặc bất kỳ
> secret nào không tải được, app **không khởi động** và log lý do.
> `USE_SECRET_MANAGER` chấp nhận các token truthy: `true`, `1`, `yes`, `on`.

### Application-level safety flags (production)

| Biến | Mô tả |
|---|---|
| `LOG_ENABLED` / `LOG_LEVEL` / `LOG_FORMAT` | Toggle + level + format (`json`/`pretty`). |
| `RATE_LIMIT_TTL` / `RATE_LIMIT_MAX` | Rate limit theo IP/user (global NestJS Throttler). |
| `BCRYPT_ROUNDS` | Cost factor cho bcrypt hash. |
| `BLOCKCHAIN_ALLOW_TEST_SIGNATURE` / `ALLOW_UI_TEST_SIGNATURE` | **Rủi ro cao** — chỉ bật trên staging/dev. |
| `MATCHING_BOOK_FULL_REFRESH` | Refresh full order book khi khởi động. |
| `GF_SECURITY_ADMIN_PASSWORD` | Mật khẩu admin Grafana. |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Telegram alert forwarding (Alertmanager bridge). |
| `SWAGGER_ENABLED` | `true` để bật `/api/docs` ở production-like (cho FE review). |

### Network / public API

| Biến | Mô tả |
|---|---|
| `APP_HOST` / `BIND_HOST` / `APP_PORT` / `APP_HOSTNAME` / `APP_PUBLIC_URL` | Listen address (mặc định `0.0.0.0:3000`); hostname + public URL cho CORS/healthcheck. |
| `KAFKA_EXTERNAL_BIND_HOST` / `KAFKA_EXTERNAL_PORT` | Listener public cho Kafka external (mặc định `0.0.0.0:29092`). |
| `CORS_ORIGIN` / `CORS_CREDENTIALS` | CORS config cho FE app domain. |
| `APP_ENV_FILE` | Tên file env mà Docker compose override (vd `.env.staging`). |

### ClickHouse / analytics

| Biến | Mô tả |
|---|---|
| `CLICKHOUSE_DB` / `CLICKHOUSE_USER` / `CLICKHOUSE_PASSWORD` / `CLICKHOUSE_PORT` / `CLICKHOUSE_TCP_PORT` | ClickHouse (audit/analytics). `CLICKHOUSE_DB=analytics` — database do `docker/scripts/clickhouse-init.sql` tạo; app chọn database qua header `X-ClickHouse-Database`. Migration scripts: `src/db/manual-sql/clickhouse/`. |

### Giao dịch và Sàn giao dịch (Trading và Exchange)

| Biến | Giá trị thông dụng |
|---|---|
| TRADING_ENVIRONMENT | `testnet` hoặc `mainnet` |
| EXCHANGE_MODE | `binance` hoặc `mock` |
| MOCK_EXCHANGE_BALANCE | (chỉ khi `EXCHANGE_MODE=mock`) Chuỗi Decimal — số dư mock trả về `getBalance` (mặc định `10000`) |
| MOCK_EXCHANGE_ORDER_STATUS_PRICE | (chỉ khi mock) Giá mock trong `getOrderStatus` (mặc định `50000`) |
| SEED_USERS_JSON | (tùy chọn, script seed) Đường dẫn file JSON users; nếu không set, dùng `src/seed/data/users.json` hoặc `users.json.example` |
| BINANCE_TESTNET_ENABLED | `true`/`false` |
| BINANCE_TESTNET_API_KEY | API key bản thử nghiệm |
| BINANCE_TESTNET_API_SECRET | API secret bản thử nghiệm |
| BINANCE_TESTNET_BASE_URL | Spot testnet: https://testnet.binance.vision |
| BINANCE_MAINNET_API_KEY | API key bản chính thức |
| BINANCE_MAINNET_API_SECRET | API secret bản chính thức |
| BINANCE_MAINNET_BASE_URL | https://fapi.binance.com |

### Đồng bộ hóa ví (Wallet sync)

| Biến | Mô tả |
|---|---|
| WALLET_SYNC_INTERVAL | Chu kỳ đồng bộ ví (ms) |
| WALLET_RECONCILIATION_THRESHOLD | Ngưỡng lệch cho việc đối soát (reconcile) |

### Blockchain (on-chain)

| Biến | Mô tả |
|---|---|
| ONCHAIN_OPERATOR_MODE | `production` (mặc định) hoặc `sandbox` — quyết định resolver họ mạng → mainnet vs testnet; khi `sandbox` thì validation bắt buộc đủ RPC sandbox (xem dưới). **Không** thay cho "PayOS sandbox" (hai khái niệm độc lập). |
| TRON_MAINNET_FULL_HOST | RPC Tron mainnet (ví dụ TronGrid) |
| SOLANA_MAINNET_URL | RPC Solana mainnet-beta |
| ETH_MAINNET_RPC_URL | RPC Ethereum mainnet |
| ETH_MAINNET_CHAIN_ID | Chuỗi Ethereum mainnet (thường `1`) |
| BSC_MAINNET_RPC_URL | RPC BNB Smart Chain mainnet |
| BSC_MAINNET_CHAIN_ID | Chuỗi BSC (thường `56`) |
| TRON_NILE_FULL_HOST | RPC Tron Nile (bắt buộc URL hợp lệ khi `ONCHAIN_OPERATOR_MODE=sandbox`) |
| TRON_SHASTA_FULL_HOST | RPC Tron Shasta (tùy chọn) |
| SOLANA_DEVNET_URL | RPC Solana devnet (bắt buộc khi `ONCHAIN_OPERATOR_MODE=sandbox`) |
| ETH_SEPOLIA_RPC_URL / ETH_SEPOLIA_CHAIN_ID | Sepolia (bắt buộc URL khi sandbox; chain id thường `11155111`) |
| BSC_CHAPEL_RPC_URL / BSC_CHAPEL_CHAIN_ID | BSC testnet Chapel (bắt buộc URL khi sandbox; chain id thường `97`) |
| ETH_HOT_WALLET_PRIVATE_KEY | Khóa bí mật ví nóng EVM (nếu dùng) |
| TRON_HOT_WALLET_PRIVATE_KEY | Khóa bí mật ví nóng Tron |
| BLOCKCHAIN_ALLOW_TEST_SIGNATURE | Chỉ dùng cho phát triển, mặc định là false |
| ALLOW_UI_TEST_SIGNATURE | `true` trên production để cho phép sửa `BLOCKCHAIN_ALLOW_TEST_SIGNATURE` qua API/UI (rất rủi ro) |
| `WALLETCONNECT_PROJECT_ID`, `REOWN_PROJECT_ID`, `WALLETCONNECT_RELAY_URL`, `WALLETCONNECT_WEBHOOK_SECRET` | WalletConnect / Reown — desktop SignClient + liên kết ví; bảng đầy đủ và luồng: **[WALLETCONNECT.md](WALLETCONNECT.md)** |

**Cấu hình runtime (UI):** Các biến ví dụ `WALLET_SYNC_INTERVAL`, `TRON_MAINNET_FULL_HOST`, `SOLANA_MAINNET_URL`, `ETH_MAINNET_RPC_URL`, `BSC_MAINNET_RPC_URL`, `BLOCKCHAIN_WITHDRAW_*`, `PLATFORM_CASH_CURRENCY_SYMBOL`, `BLOCKCHAIN_DEPOSIT_*_TO_USDT_RATE`, … được seed vào bảng `system_configs` khi khởi động (nếu thiếu) và có thể chỉnh qua **GET/PATCH `/api/v1/system-configs/runtime`** (JWT + `FINANCE_MANAGER`/`ADMIN` + permission tương ứng). Giá trị đọc thực tế: **Redis cache → PostgreSQL (`system_configs`) → fallback `.env`**. Tab **Platform** trên màn **Payment Configuration** (Flutter) gọi các endpoint này.

### PayOS

Nguồn cấu hình **ưu tiên**: bản ghi **active** trong DB (`payment_method_configs`, loại `PAYOS`, network `MAINNET`) qua UI Payment Configuration. **`PAYOS_*` trong `.env` là fallback** khi chưa có cấu hình PayOS active trong DB (xem `DepositsService.resolvePayOSConfig`).

**Khi nào cần điền `.env` PayOS:** triển khai mới chưa seed DB, môi trường dev/staging không dùng UI Payment Configuration, hoặc cố ý muốn một bộ credential mặc định trước khi bật bản ghi DB. Khi đã có PayOS active trong DB, `.env` không bắt buộc cho luồng nạp (trừ khi code đọc thêm key khác).

**PayOS sandbox vs production** là tài khoản / dashboard merchant PayOS (API key khác nhau). **`ONCHAIN_OPERATOR_MODE`** chỉ điều khiển stack on-chain (mainnet vs Nile/Sepolia/Chapel/devnet) — hai trục này độc lập; có thể vừa PayOS production vừa on-chain sandbox trên một instance (không khuyến nghị cho tiền thật nếu không kiểm soát UI/badge).

| Biến | Mô tả |
|---|---|
| PAYOS_CLIENT_ID | ID khách hàng của Merchant |
| PAYOS_API_KEY | API key |
| PAYOS_CHECKSUM_KEY | Khóa xác thực chữ ký/webhook |
| PAYOS_RETURN_URL | URL chuyển hướng khi thanh toán xong |
| PAYOS_CANCEL_URL | URL chuyển hướng khi hủy thanh toán |
| PAYOS_DEPOSIT_CURRENCY_SYMBOL | Symbol ví được cộng sau khi thanh toán được xác nhận (ví dụ `USDT`) |
| PAYOS_FIAT_SYMBOL | Đơn vị fiat mà số tiền PayOS thể hiện (ví dụ `VND`) |
| PAYOS_FIAT_TO_QUOTE_RATE | Tỷ giá: 1 đơn vị fiat → bao nhiêu đơn vị quote (ví dụ USDT) |
| PAYOS_FX_SPREAD_BPS | Spread chuyển đổi (basis points; 100 bps = 1 %) |

## Production và PayOS

`NODE_ENV=production` **không** còn bắt buộc đủ toàn bộ biến `PAYOS_*` lúc khởi động. Trước khi bật nạp PayOS trên production, vận hành cần đảm bảo **ít nhất một** nguồn (DB hoặc `.env`); nếu thiếu cả hai, lỗi sẽ phát sinh khi xử lý nạp (message rõ từ `resolvePayOSConfig`).

## Secret Manager (GCP) — incident 2026-09-07

Sau incident secret leak 2026-09-07 (xem [`SECURITY_INCIDENT_RUNBOOK.md`](SECURITY_INCIDENT_RUNBOOK.md)), team đang migrate từ `.env` plaintext sang GCP Secret Manager:

- Bật `USE_SECRET_MANAGER=true` + `GOOGLE_CLOUD_PROJECT=...`.
- Backend đọc các key này qua `SecretManagerServiceClient().accessSecretVersion()` trong `bootstrap-secrets.ts`, rồi ghi vào `process.env` **trước** khi Nest khởi động — nên `ConfigService.get()` và các consumer đọc secret (DB core + market TS, Redis, JWT + refresh, wallet/Binance credential encryption, PayOS, Cloudinary, SMTP, Binance testnet + mainnet, TronGrid, Reown/WalletConnect, Vilao, ClickHouse, deposit-watcher webhook) đều hoạt động như bình thường.
- `SECRET_NAMES` là **allowlist đóng** — secret không có trong danh sách sẽ **không** được load từ Secret Manager. Thêm secret mới cần thêm entry ở `src/config/bootstrap-secrets.ts`.
- Rotate secret trong GCP cần **restart service** — app không tự refresh giá trị đã nạp.

Rotate ngay khi có leak — không đợi cuối chu kỳ (xem [`docs/security/secret-rotation.md`](security/secret-rotation.md)).

## Lưu ý thực tế

- Không lưu (commit) file `.env` thực tế lên kho mã nguồn. Đã có `.gitignore` cover `firebase-service-account.json`, `.env.*` (không phải `.env.*.example`).
- Nếu thay đổi biến môi trường, phải khởi động lại backend (trừ các key runtime đã lưu trong `system_configs` / chỉnh qua UI — chúng áp dụng sau khi cache Redis hết hạn hoặc sau PATCH).
- Trong nhật ký (logs), hãy ưu tiên kiểm tra thông báo "Environment validation failed" nếu ứng dụng không khởi động được.
- Thêm biến mới cho **`ConfigService`** (hoặc cho code đọc qua cùng cơ chế validate): cập nhật **`env.validation.ts`** (`EnvironmentVariables` + `envVarKeys`), không chỉ `env.example`. Chạy `npm run audit:config` để xác minh.
- Đối với biến mới thuộc nhóm runtime config (DB đè env): đăng ký trong `src/modules/system-config/runtime-settings.definitions.ts` và thêm migration `Add<NewCategory>ToSystemConfigs` nếu enum `system_configs_category_enum` cần value mới (xem pattern trong `1700000002000-AddAuthSecurityCategoryToSystemConfigs.ts`).
