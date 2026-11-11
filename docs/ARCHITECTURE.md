# Kiến trúc backend — trạng thái hiện tại

> Last reviewed: 2026-09-07 — verified against `src/modules/system-config/`, `src/modules/ai-assistant/`, `src/modules/treasury-e2e-config/`, `src/modules/blockchain/deposit-watcher/`, `src/config/data-source.ts`, `src/migrations/1700000002000-AddAuthSecurityCategoryToSystemConfigs.ts`, `src/migrations/1800000001014-AddFraudRiskFlagsAndThresholds.ts`, `src/migrations/1800000001020-AddOutboxDlqRetryCounter.ts`, `src/common/outbox/`.

Tài liệu này mô tả **những gì đã có trong mã nguồn** (outbox relay, CQRS bus, read model, UoW, ranh giới module, runtime settings). Biến env: [ENV_CONFIG_USAGE.md](ENV_CONFIG_USAGE.md). Checklist rollout: [ARCHITECTURE_FULL_ROLLOUT.md](ARCHITECTURE_FULL_ROLLOUT.md). Còn lại: [DATA_ACCESS_PATTERNS.md](DATA_ACCESS_PATTERNS.md), [REDIS_USAGE.md](REDIS_USAGE.md), [worker-pool-inventory.md](worker-pool-inventory.md), [DDD_ARCHITECTURE.md](DDD_ARCHITECTURE.md), [ALGORITHMS_AUDIT.md](ALGORITHMS_AUDIT.md).

## Tổng quan

- **NestJS + TypeORM + PostgreSQL** cho persistence chính; **Redis** cho cache, distributed lock, pub/sub và outbox relay coordination; **Bull** queue cho outbox relay; **ClickHouse** (profile clickhouse) cho analytics; **TimescaleDB** (profile timescale) cho market read store.
- **Clean Architecture** đầy đủ: `auth`, `orders` (và các module hybrid đang được tách lớp `application/queries` dần).
- **Transactional outbox** (`integration_outbox`): ghi cùng transaction với thay đổi nghiệp vụ; **Bull** (`outbox-relay`) + Redis lock gọi `OutboxRelayService.flushOnce`, mỗi dòng xử lý trong transaction riêng và gọi **`OutboxIntegrationSyncService.dispatchRow`** (đồng bộ read model + notification — không fire-and-forget qua `EventBus` cho luồng này).
  - **Bounded DLQ retry** (mục §9 trong [kafka-kraft.md](kafka-kraft.md)): cột `integration_outbox.dlq_retry_count` + `EVENT_OUTBOX_DLQ_MAX_RETRIES` (default 3) chặn poisoned message retry vô hạn.
- **`@nestjs/cqrs`**: `ApplicationBusModule` + `ApplicationBusService` (command/query bus ứng dụng).
- **Read model**: `read_market_pairs` + `READ_MARKETS_FROM_PROJECTION`; on-chain deposit **`read_onchain_deposits`** + `READ_MODEL_ONCHAIN_DEPOSITS` (chi tiết relay + merge: [ARCHITECTURE_FULL_ROLLOUT.md](ARCHITECTURE_FULL_ROLLOUT.md)).
- **DDD pilot**: aggregate ví dụ trong `orders` (domain), kèm spec — không bắt buộc mọi module đã có aggregate.
- **Runtime settings**: `system-config` module cung cấp `SystemConfigService.resolve(key, envFallback)` đọc **DB → Redis cache → env → mặc định**. Cho phép operator chỉnh runtime config qua `GET/PATCH /api/v1/system-configs/runtime` mà không cần redeploy.
- **AI Help Desk** (`ai-assistant`): Vilao LLM + per-user rate limit + daily token budget; không đi vào critical path trading.
- **Treasury E2E config**: config trong DB (`treasury_e2e_configs`) + admin UI; runner `treasury:daily` ưu tiên DB, fallback env. Plan + deviation: [TREASURY_E2E_CONFIG_DB_UI_PLAN.md](TREASURY_E2E_CONFIG_DB_UI_PLAN.md).
- **Ranh giới module**: `npm run lint:boundaries` (`scripts/check-module-boundaries.mjs` + allowlist tạm).
- **Direct `dataSource.transaction` guard**: `npm run lint:uow` (`scripts/check-uow-policy.mjs` + allowlist tạm).
- **Env keys audit**: `npm run audit:config` (`scripts/audit-config-keys.mjs`) — so sánh `.env.*.example` ↔ `env.validation.ts`, bắt biến "có trong file nhưng không vào whitelist" (đã gặp với `WALLETCONNECT_*`, `VILAO_*`).

## Luồng ghi markets + outbox

1. `MarketsService` (ghi) chạy trong **`UnitOfWork.run`**.
2. Repository dùng **`createWithinTransaction` / `updateWithinTransaction`** trên cùng `EntityManager` với outbox.
3. **`OutboxAppender`** chèn hàng `integration_outbox` trong cùng transaction.
4. **`OutboxRelayService`** (Bull + Redis lock `outbox:relay:lock`, TTL 45s) khóa từng dòng outbox, gọi **`OutboxIntegrationSyncService`**, rồi mới gán `published_at`. Đồng bộ `read_market_pairs` nằm trong dispatch (cùng pattern với pilot markets trong code).

Migration tạo bảng: `src/migrations/1800000001004-CreateIntegrationOutboxAndReadMarketPairs.ts`.

**Cột giá của projection:** `read_market_pairs` ban đầu chỉ có identity + `is_active`, nên read-model path phải hardcode `price_scale`/`amount_scale`/fee rate và dùng `updated_at` cho `created_at` — lệch so với bảng ghi `market_pairs`. Migration `src/migrations/1800000001021-AddReadMarketPairsPricingColumns.ts` bổ sung `price_scale`, `amount_scale`, `min_order_amount`, `maker_fee_rate`, `taker_fee_rate`, `created_at` (backfill từ `market_pairs`). Payload outbox `MarketPair.Created@v1` / `MarketPair.Updated@v1` giờ mang theo các trường này, và `MarketPairReadModelSyncApplierService` upsert xuống projection — nhờ đó `MarketReadModelRepository.findPairsPaginated` trả payload giống hệt nguồn ghi.

### Outbox relay (semantics)

- Cron `@Cron(EVERY_10_SECONDS)` ở `OutboxRelayEnqueueScheduler` → enqueue job `flush` vào Bull queue `OUTBOX_RELAY_QUEUE` → `OutboxRelayProcessor.handleFlush` gọi `flushOnce()`.
- Distributed lock: `withDistributedLock(redisService, { lockKey: 'outbox:relay:lock', ttlSeconds: 45 })`.
- Trong lock: lặp tối đa 50 row, mỗi row là 1 transaction riêng (`pessimistic_write` + `skip_locked`).
- Sau flush thành công, retry tối đa `EVENT_OUTBOX_DEAD_LETTER_RETRY_PER_FLUSH` dead-letter rows cũ nhất.
- **Bounded DLQ retry**: cột `integration_outbox.dlq_retry_count` (migration `1800000001020-AddOutboxDlqRetryCounter.ts`) được atomic increment mỗi lần reset dead-letter; SQL guard `COALESCE(dlq_retry_count, 0) < :max` (max = `EVENT_OUTBOX_DLQ_MAX_RETRIES`, default 3) đảm bảo poisoned message không churn vô hạn. Khi budget cạn, relay tăng metric `outbox_relay_dlq_retry_skipped_total{event_type=…}` + log warn; row nằm yên trong dead-letter cho tới khi operator replay thủ công qua `POST /admin/outbox/{id}/replay`.

## Luồng đọc markets từ projection

- Khi `READ_MARKETS_FROM_PROJECTION=true|1|yes`, `GetMarketPairQuery.findAll` đọc từ `read_market_pairs` **chỉ khi** không cần ticker kèm list, không search/filter symbol phức tạp, không `sortBy` tùy biến — các trường hợp còn lại fallback `MarketsService` (nguồn ghi).
- **`findOne` / `findBySymbol` / `findActive`** vẫn qua service hiện tại (chưa chuyển hết sang projection).

**Vận hành:** bật flag production chỉ sau khi relay đã chạy ổn định và `read_market_pairs` đã được projector cập nhật; nếu không, list có thể thiếu hoặc lệch so với bảng ghi.

## Runtime settings (system-config)

`system-config` module expose `SystemConfigService.resolve(key, envFallback, defaultValue)` theo thứ tự ưu tiên:

1. **PostgreSQL** bảng `system_configs` (`category`, `key`, `value`, `updated_at`, `updated_by_user_id`).
2. **Redis cache** (key `system_config:{key}`, TTL ~60s) — invalidate khi `PATCH` qua endpoint runtime.
3. **`.env` fallback** (chỉ cho key nằm trong whitelist).
4. **Default value** mã cứng trong `runtime-settings.definitions.ts`.

API runtime:

- `GET /api/v1/system-configs/runtime/:category` — ADMIN/RISK_OFFICER/FINANCE_MANAGER + permission tương ứng (vd `system_configs:read_runtime`).
- `PATCH /api/v1/system-configs/runtime/:category` — bulk update cho category (vd `AUTH_SECURITY`, `MARKET_MAKER`, `OPS`, `TREASURY_WALLET_TOTP_REQUIRED`).

Các category runtime đang được seed:

| Category | Key ví dụ | Permission |
|---|---|---|
| `OPS` | `trading.max_slippage_pct`, `trading.price_stale_threshold_ms`, `system.scheduler.interval_ms` | `OPS:MANAGE` |
| `MARKET_MAKER` | `market_maker.default_spread_bps`, `market_maker.max_active_pairs` | `MARKET_MAKER:MANAGE` |
| `AUTH_SECURITY` | `EMAIL_VERIFICATION_REQUIRED` (mặc định `true`) | `AUTH_SECURITY:MANAGE` |
| `TREASURY_WALLET_TOTP_REQUIRED` | `treasury.wallet.totp_required` (bool, mặc định `false`) | `TREASURY:MANAGE` |
| `KAFKA_DLQ_TOPIC_ENABLED` | `kafka.dlq_topic_enabled` (mirror env) | `OPS:MANAGE` |

Chi tiết whitelist + mặc định: `src/modules/system-config/runtime-settings.definitions.ts`. Migration thêm enum `auth_security`: `src/migrations/1700000002000-AddAuthSecurityCategoryToSystemConfigs.ts`.

### Email verification runtime setting

`EMAIL_VERIFICATION_REQUIRED` là runtime setting boolean, mặc định `true` (secure by default), thuộc category `AUTH_SECURITY` (`auth_security` trong PostgreSQL enum `system_configs_category_enum`). `SystemConfigService.isEmailVerificationRequired()` resolve theo DB → Redis cache → env → mặc định `true`.

Khi giá trị là `false`, backend bỏ qua toàn bộ email-OTP gate cho đổi mật khẩu, đổi email, contact-email OTP và thao tác thêm/xóa ví. Chỉ ADMIN có thể xem/sửa category qua `GET/PATCH /api/v1/system-configs/runtime/auth_security`. Flutter hiển thị setting này trong tab **Auth & Security** của **Payment Configuration → Platform**, chỉ cho ADMIN.

### PostgreSQL enum migration ngoài transaction

`src/config/data-source.ts` và migration runner dùng `migrationsTransactionMode: 'each'`, nhưng PostgreSQL không cho phép `ALTER TYPE ... ADD VALUE` chạy trong transaction. Migration thêm `auth_security` vì vậy phải kiểm tra `queryRunner.isTransactionActive`, commit transaction do TypeORM mở (nếu có), chạy `ALTER TYPE "public"."system_configs_category_enum" ADD VALUE IF NOT EXISTS 'auth_security'` trên connection không có transaction, rồi mở transaction mới để phần migration tiếp theo vẫn an toàn. Xem `src/migrations/1700000002000-AddAuthSecurityCategoryToSystemConfigs.ts` làm reference implementation; không thay đổi migration này sau khi đã deploy.

## AI Help Desk (ai-assistant)

Module `ai-assistant` cung cấp hỗ trợ người dùng dựa trên **Vilao LLM** (OpenAI-compatible API):

- Endpoint user: `POST /api/v1/ai-assistant/chat` (auth: JWT) — prompt + history ngắn; trả về answer + token usage.
- Endpoint admin: `GET/PATCH /api/v1/ai-assistant/rate-limit` — xem/sửa per-user rate-limit và daily token budget (runtime override qua `system-config`).
- Rate limit: per-user, default 20 req / min (`VILAO_RATE_LIMIT_PER_USER_PER_MIN`). Khi vượt → trả lỗi `AI_RATE_LIMIT_EXCEEDED`.
- Token budget: per-user per-day, default 100k tokens (`VILAO_DAILY_TOKEN_BUDGET_PER_USER`). Khi hết → trả lỗi `AI_DAILY_BUDGET_EXCEEDED`.
- Model: default `gx/gpt-5.4` (`VILAO_DEFAULT_MODEL`), fast model cho classification `openai/gpt-4o-mini` (`VILAO_FAST_MODEL`). Embedding: `openai/gpt-4o-mini` (`VILAO_EMBEDDING_MODEL`).
- Lưu trữ: bảng `ai_assistant_conversations` + `ai_assistant_messages`; migration `1800000001019-CreateAiAssistantTables.ts`.
- Không gọi Vilao từ critical path (matching/orders/treasury/blockchain). Tất cả call đều đi qua `AiAssistantService.chat(prompt)` có guard.

## Blockchain deposit watcher

`src/modules/blockchain/deposit-watcher/` thay thế cho polling cũ:

- Cursor-based (`deposit_watcher_cursors` table) — không poll lại từ genesis.
- On-chain log index (`onchain_tx_log_index`) — track tx hash đã xử lý để idempotent.
- Migration: `1800000001011-CreateDepositWatcherCursors.ts` + `1800000001007-CreateBlockchainTablesAndFixEventType.ts`.
- Scheduler: `BlockchainDepositWatcherScheduler` (cron từ `system_config_ops.scheduler.interval_ms`).

## Observability

- **OpenTelemetry**: span quanh **`UnitOfWork.run`**, **`OutboxRelayService.flushOnce`**, **`WorkerPoolService.run`** (Piscina), `OutboxIntegrationSyncService.dispatchRow`.
- **Bull Board UI** tại `/admin/queues` (JWT + ADMIN role, mounted bởi `BullBoardAuthMiddleware` trong `AppModule.configure()`).
- **Outbox metrics**: `outbox_unpublished_rows`, `outbox_dead_letter_rows`, `outbox_oldest_unpublished_age_seconds`, `outbox_oldest_dead_letter_age_seconds`, `outbox_flush_duration_seconds`, `outbox_relay_published_total`, `outbox_relay_failures_total`, `outbox_relay_dead_lettered_total`, `outbox_relay_dlq_retry_skipped_total`.

## Tài liệu liên quan

| Tài liệu | Nội dung |
|----------|----------|
| [ARCHITECTURE_FULL_ROLLOUT.md](ARCHITECTURE_FULL_ROLLOUT.md) | Outbox relay (skip_locked, `published_at`), read on-chain deposits, notification idempotent, DLQ retry, bounded DLQ cap |
| [bounded-contexts.md](bounded-contexts.md) | Bối cảnh giới hạn, ACL |
| [ubiquitous-language.md](ubiquitous-language.md) | Thuật ngữ |
| [DDD_ARCHITECTURE.md](DDD_ARCHITECTURE.md) | Hybrid DDD + Clean Architecture |
| [DATA_ACCESS_PATTERNS.md](DATA_ACCESS_PATTERNS.md) | Repository, TransactionContext, UoW + outbox |
| [REDIS_USAGE.md](REDIS_USAGE.md) | Cache, lock, idempotency |
| [ALGORITHMS_AUDIT.md](ALGORITHMS_AUDIT.md) | Matching, OHLC, indicators, risk, consistency, security |
| [worker-pool-inventory.md](worker-pool-inventory.md) | Piscina tasks |
| [ENV_CONFIG_USAGE.md](ENV_CONFIG_USAGE.md) | Biến môi trường |
| [KAFKA_LOCAL_DEV_LIFECYCLE.md](KAFKA_LOCAL_DEV_LIFECYCLE.md) | Kafka KRaft + DLQ retry + idempotent producer |
| [kafka-kraft.md](kafka-kraft.md) | Cấu hình KRaft (KIP-500) |
| [WALLETCONNECT.md](WALLETCONNECT.md) | WC v2 / Reown |
| [ERROR_CODES.md](ERROR_CODES.md) | Stable error code registry |
| [TREASURY_E2E_CONFIG_DB_UI_PLAN.md](TREASURY_E2E_CONFIG_DB_UI_PLAN.md) | Treasury E2E config DB-first |
