# Vai trò của Redis, Kafka, ClickHouse, TimescaleDB trong dự án hiện tại

> **Last reviewed: 2026-09-10**
>
> Tài liệu mô tả **cách từng infrastructure service thực sự được sử dụng** trong codebase hiện tại — không phải "có thể làm gì". Mỗi service đều ở trạng thái **opt-in qua feature flag / Docker profile**; stack vẫn chạy đầy đủ khi thiếu chúng.
>
> Đối tượng: developer mới onboard, operator chạy staging, kỹ sư muốn hiểu kiến trúc.

## Tóm tắt một dòng mỗi service

| Service | Một dòng | Bắt buộc? | Profile |
|---|---|---|---|
| **Redis** | Cache + pub/sub + distributed lock + Bull queue + Socket.IO adapter | ✅ Có (mặc định) | Không (luôn chạy) |
| **Kafka** | Optional event bus cho hệ thống ngoài; source-of-truth là Postgres + Outbox | ❌ Tùy chọn | `--profile kafka` |
| **ClickHouse** | Audit log từ outbox (Phase 5c) — module đã viết nhưng **chưa wire** vào AppModule | ❌ Tùy chọn | `--profile clickhouse` |
| **TimescaleDB** | Time-series read store cho OHLCV/ticker/trades — đã có wiring nhưng **`DatabaseProvidersModule` chưa được import** vào AppModule | ❌ Tùy chọn | `--profile timescale` |

---

## 1. Redis — Core (luôn chạy)

**Vai trò**: Đa năng. Không chỉ cache — Redis là xương sống cho nhiều concern then chốt.

### Use case chính

| Concern | Cách dùng | File / Pattern |
|---|---|---|
| **Cache-aside** | `CacheService.getOrSet()` với TTL mặc định 3600s; metric `cache.hit/miss` | `src/common/services/cache.service.ts` |
| **Pub/Sub** | 7+ channel broadcast sự kiện (notifications, wallet balance, treasury, payment_config, system-config update) → `NotificationsGateway` re-broadcast qua WebSocket | `src/common/services/redis.service.ts`, `src/modules/notifications/notifications.gateway.ts:71-175` |
| **Socket.IO adapter** | Multi-instance WebSocket scaling: publisher/subscriber Redis để room broadcast xuyên instance | `src/modules/trading/websocket/trading.gateway.ts:93-105` (`createAdapter`) |
| **Distributed lock** | Lua compare-and-delete. 3 module quan trọng dùng: matching engine (per-pair), outbox relay, treasury operations | `src/common/utils/redis-distributed-lock.ts` |
| **Bull queue** | 5 queue background: `matching`, `treasury-ops`, `payment-config-activation`, `deposit-watcher`, `outbox-relay` | `app.module.ts:114-119` + `src/common/bull-board/bull-board.service.ts` |
| **Circuit breaker state** | `circuit:halt:{pairId}`, `circuit:price:{pairId}` — TTL 60–300s | `src/modules/matching/domain/services/circuit-breaker.service.ts` |
| **Idempotency** | `order:idempotency:{userId}:{key}` — TTL 24h, dùng `setIfNotExists` (NX EX) | `src/modules/orders/application/use-cases/create-order.use-case.ts:21-22` |
| **Runtime config cache** | Hash `global:system_configs` + cache `system-config:{key}` TTL 60s + channel `system-config:invalidate` | `src/modules/system-config/system-config.service.ts` |
| **AI assistant rate-limit** | `ai:rl:{userId}` (INCR + EXPIRE) + `ai:budget:{userId}:{yyyymmdd}` TTL 25h | (docs/REDIS_USAGE.md) |
| **WalletConnect session** | `wc:auth:session:{sessionId}` TTL ~5 phút | docs/WALLETCONNECT.md |

### Tại sao Redis bắt buộc?

- **Không thể scale Socket.IO** multi-instance mà không có Redis adapter (room sẽ lệch giữa các pod).
- **Không có distributed lock** → matching engine chạy 2 replica sẽ double-spend cùng một order book.
- **Bull queue cần Redis** → outbox relay + DLQ + cron-like jobs đều chạy trên Redis.
- **Outbox relay** dùng `outbox:relay:lock` (TTL 45s) để tránh 2 instance flush trùng.

### Env vars

```env
REDIS_HOST=redis            # container DNS trong Docker network
REDIS_PORT=6379
REDIS_PASSWORD=             # trống → no auth (dev); staging thì bắt buộc
REDIS_DB=0
```

### Tài liệu liên quan

- [`docs/REDIS_USAGE.md`](REDIS_USAGE.md) — danh sách key patterns + channels.
- `src/common/services/redis.service.ts` — singleton 3-client (main/publisher/subscriber).
- `src/modules/redis/redis.module.ts` — `@Global()` module.
- `docker/docker-compose.infrastructure.yml` — Redis 7-alpine container.

---

## 2. Kafka — Optional event bus cho hệ thống bên ngoài

**Vai trò**: Publish integration events ra ngoài cho downstream services (analytics, search, notification cross-service). Source of truth vẫn là **Postgres + Outbox table**.

### Pattern chính: Transactional Outbox

```
Business tx (Postgres)
  └─ mutate orders/wallets/trades
  └─ OutboxAppender.append(em, …) ← cùng tx, insert vào integration_outbox

OutboxRelayEnqueueScheduler @Cron(EVERY_10_SECONDS)
  └─ outboxQueue.add('flush', {})

OutboxRelayProcessor (Bull worker, Redis-backed)
  └─ OutboxRelayService.flushOnce()
       ├─ Redis lock outbox:relay:lock (TTL 45s)
       ├─ SELECT … FOR UPDATE SKIP LOCKED (≤50 rows)
       ├─ projection sync (DB) — luôn chạy
       └─ outboxPublisher.publish(row) ← DI token: noop | kafka
              └─ KafkaProducerCircuitBreakerService
                    ├─ CLOSED → KafkaOutboxEventPublisher → producer.send
                    └─ OPEN → fast-fail (5 fail liên tiếp → OPEN 60s)
```

### 3 đặc điểm quan trọng

1. **Default driver = `noop`**: Không cần Kafka container để chạy app. `EVENT_PUBLISHER_DRIVER=noop` (mặc định) chỉ mark `published_at` trong outbox, projection sync vẫn chạy bình thường.
2. **Producer config**: `idempotent=true`, `acks=-1`, `maxInFlightRequests=1` → an toàn cho retry, không mất message, không duplicate trong cùng session.
3. **Circuit Breaker**: 5 fail liên tiếp → OPEN 60s → HALF_OPEN 1 trial → CLOSED nếu OK. Ngăn cascading failure khi Kafka down.

### Topics produced (24 event types)

Default topic với `KAFKA_TOPIC_PREFIX=kryptos-core`:

| Event type | Topic |
|---|---|
| `MarketPair.Created@v1` | `kryptos-core.marketpair.created.v1` |
| `OnchainDeposit.Submitted@v1` | `kryptos-core.onchaindeposit.submitted.v1` |
| `order.created` | `kryptos-core.order.created` |
| `order.cancelled` | `kryptos-core.order.cancelled` |
| `trade.executed` | `kryptos-core.trade.executed` |
| `wallet.balance_changed` | `kryptos-core.wallet.balance_changed` |
| `market.ticker_updated` | `kryptos-core.market.ticker_updated` |
| ... (+17 type khác) | |

DLQ: `{prefix}.dlq.{event_type}` — publish khi `publish_attempts ≥ 5`.

### Topics consumed

**Chưa active**. `src/common/kafka/kafka-consumer-runner.service.ts` đã viết xong nhưng:
- `KafkaModule` **chưa được import vào `AppModule`** (dead code).
- `KAFKA_CONSUMERS_ENABLED` env var được reference trong code nhưng **không có trong `env.validation.ts`** → luôn `undefined` → `false`.

> ⚠️ Naming mismatch: producer topic dùng `kryptos-core.{eventType...}`, consumer scaffold dùng `crypto.{eventType...}` (legacy). Cần align trước khi enable.

### Khi nào cần bật Kafka

- Tích hợp với hệ thống downstream (BI, search indexer, notification center ngoài app).
- Scale horizontal với cross-service event flow.
- Hiện **không bắt buộc** cho trading core — Postgres + Outbox + projection sync đã đủ.

### Env vars

```env
EVENT_OUTBOX_ENABLED=true                  # master switch
EVENT_PUBLISHER_DRIVER=noop                # noop | kafka (driver factory)
KAFKA_BROKERS=                             # comma-separated, e.g. localhost:29092
KAFKA_CLIENT_ID=kryptos-core-backend-outbox
KAFKA_TOPIC_PREFIX=kryptos-core
KAFKA_PRODUCER_IDEMPOTENT=true
KAFKA_PRODUCER_MAX_IN_FLIGHT=1
KAFKA_PRODUCER_ACKS=-1
EVENT_OUTBOX_MAX_ATTEMPTS=5
EVENT_OUTBOX_DLQ_MAX_RETRIES=3
KAFKA_DLQ_TOPIC_ENABLED=true
```

### Tài liệu liên quan

- `src/common/outbox/` — toàn bộ outbox machinery.
- `src/common/kafka/` — consumer scaffolding (chưa active).
- [`docs/KAFKA_LOCAL_DEV_LIFECYCLE.md`](KAFKA_LOCAL_DEV_LIFECYCLE.md) — spec toàn diện.
- [`docs/kafka-kraft.md`](kafka-kraft.md) — KRaft combined mode setup.
- `docker/docker-compose.infrastructure.yml` — `kafka` service dưới profile `kafka`.

---

## 3. ClickHouse — Audit log sink (Phase 5c, chưa wire)

**Vai trò**: Ghi event-audit copy từ outbox vào ClickHouse để query phân tích compliance/audit lâu dài (Postgres không phù hợp giữ event log nhiều năm).

### Đặc điểm then chốt

1. **Module đã viết nhưng chưa wire**: `src/common/clickhouse/clickhouse.module.ts` được khai báo, nhưng **không có module nào import nó** (verified — không có match `ClickHouseModule` trong `imports`). Hệ quả: `ClickHouseAuditConsumerService` **không bao giờ được instantiate** ở runtime.
2. **Không dùng official SDK**: `@clickhouse/client` **không có trong `package.json`**. Service dùng global `fetch` + manual SQL string-build. Phase 5c = basic sink, không phải heavy integration.
3. **Schema qua Docker init-volume**: `docker/scripts/clickhouse-init.sql` được mount vào `/docker-entrypoint-initdb.d/`, chạy 1 lần khi container khởi tạo volume trống. **Không có migration runner**.

### Schema (từ `docker/scripts/clickhouse-init.sql`)

```sql
CREATE DATABASE IF NOT EXISTS analytics ENGINE = Atomic;

CREATE TABLE IF NOT EXISTS analytics.event_audit_log (
    event_id String,
    event_type LowCardinality(String),
    aggregate_type LowCardinality(String),
    aggregate_id String,
    occurred_at DateTime64(3, 'UTC'),
    producer LowCardinality(String),
    schema_version UInt16,
    correlation_id String,
    partition_key String,
    payload String,
    ingested_at DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(occurred_at)
ORDER BY (event_type, aggregate_id, occurred_at, event_id);

-- Forward-looking (chưa có code writer):
CREATE TABLE IF NOT EXISTS analytics.order_stats          -- SummingMergeTree, TTL 90d
CREATE MATERIALIZED VIEW analytics.order_stats_mv
CREATE TABLE IF NOT EXISTS analytics.balance_aggregates    -- SummingMergeTree, TTL 90d
```

### Intended flow (chưa chạy)

1. Domain code append row vào `integration_outbox` (Postgres) trong cùng tx.
2. `OutboxRelayService` publish row → set `published_at`.
3. **`ClickHouseAuditConsumerService.processAuditEvents()`** đọc row có `published_at IS NOT NULL AND dead_lettered_at IS NULL`, INSERT vào `analytics.event_audit_log` qua HTTP Basic auth.
4. Prometheus: `clickhouse_audit_processed_total` / `clickhouse_audit_failed_total`.

> ⚠️ **Dedup chưa giải quyết**: `fetchUnauditedEvents()` re-SELECT mọi row published mỗi lần chạy (không có `audited_at` watermark). Code có comment "production cần bảng tracking riêng". Có thể reuse `processed_integration_events` (đã tồn tại).

### Khi nào cần bật ClickHouse

- Compliance audit > 1 năm (Postgres partition cồng kềnh).
- Analytics / dashboard query nặng về event volume (order_stats, balance_aggregates).
- Hiện **không cần thiết** cho core trading.

### Env vars

```env
ANALYTICS_ENABLED=false                    # master switch
CLICKHOUSE_URL=http://127.0.0.1:8123       # HTTP interface
CLICKHOUSE_USER=default
CLICKHOUSE_PASSWORD=
CLICKHOUSE_DB=analytics                    # database chứa event_audit_log
```

Database `analytics` (cùng `order_stats`, `order_stats_mv`, `balance_aggregates`) được tạo bởi
`docker/scripts/clickhouse-init.sql`. App chọn database qua HTTP header `X-ClickHouse-Database`
— ClickHouse **không** hỗ trợ query parameter `default_database` (sẽ lỗi `UNKNOWN_SETTING`).

> **Lưu ý volume:** init SQL chỉ chạy ở lần init container **đầu tiên**. Nếu volume đã tồn
> tại, script không chạy lại — áp dụng DDL thủ công bằng
> `clickhouse-client --queries-file docker/scripts/clickhouse-init.sql` hoặc chạy
> `src/db/manual-sql/clickhouse/create-event-audit-log.sql` (cùng target `analytics`).

### Tài liệu liên quan

- `src/common/clickhouse/` — service + module.
- `src/db/manual-sql/clickhouse/create-event-audit-log.sql` — DDL (duplicated với docker-init).
- `docker/scripts/clickhouse-init.sql` — schema init qua volume mount.
- `docker/docker-compose.infrastructure.yml` — `clickhouse` service dưới profile `clickhouse`.

---

## 4. TimescaleDB — Time-series read store (chưa wire)

**Vai trò**: Tối ưu read path cho dữ liệu thị trường time-series (OHLCV candles, ticker 24h, recent trades) bằng hypertable + continuous aggregates.

### Đặc điểm then chốt

1. **Wiring tồn tại nhưng chưa active**: `DatabaseProvidersModule` đã được **import** trong `app.module.ts` nhưng **chưa được thêm vào `imports: []`** (verified — provider `MARKET_TS_DB` không bao giờ chạy). Hệ quả: tất cả consumer dùng `@Optional() @Inject(MARKET_TS_DB)` đều nhận `null` → fallback về core Postgres.
2. **Code path tồn tại nhưng unreachable**: `MarketReadModelRepository` đã viết sẵn để query từ `MARKET_TS_DB`, nhưng `shouldUseReadModel()` luôn trả `false` vì `MARKET_TS_DB` = `null`.
3. **Hypertables CHƯA deployed**: bảng projection vẫn nằm trong core Postgres. **Drizzle migration runner không apply lệnh `CREATE EXTENSION` tự động** → nếu bật Timescale phải chạy SQL thủ công một lần trước khi tạo hypertable.

### 3 bảng projection (currently trong core Postgres)

| Bảng | Entity | Use case |
|---|---|---|
| `read_market_trades` | `ReadMarketTrade` | Recent trades (executed_at) |
| `read_market_tickers` | `ReadMarketTicker` | 24h ticker (ticker_timestamp) |
| `read_market_ohlcv` | `ReadMarketOhlcv` | OHLCV candles 6 intervals (open_time) |

Hiện tại 3 bảng này **nằm trong core Postgres** — schema khai báo trong `src/db/schema/read-models.ts`, migration `drizzle/0000_baseline.sql` chạy trên `CORE_DB`. Bật Timescale = swap read path sang `MARKET_TS_DB`, projection vẫn ghi vào cùng schema.

### Read path orchestration (`markets.service.ts`)

```
GET /markets/:id/ohlcv|ticker|trades
  ├─ 1. shouldUseReadModel() ? MARKET_TS_DB.readMarketOhlcvRepo : core MarketRepository
  ├─ 2. Fallback: BinanceOHLCVProvider (REST + Redis ZSET cache TTL 7d)
  └─ 3. Real-time: BinancePriceFeedService WebSocket + TradingPriceStreamService in-memory agg
```

`shouldUseReadModel()` = `MARKET_READ_SOURCE==='timescale' AND MARKET_TS_ENABLED==='true' AND MARKET_TS_DB != null` → tất cả 3 điều kiện phải pass.

### Aggregation không có cron

Candles **không có batch job cron**. Hai cơ chế:

1. **Outbox-driven per-trade upsert**: `MarketOhlcvReadModelSyncApplierService.applyFromOutboxRow()` chạy mỗi `TradeExecuted` event → upsert 6 interval (60/300/900/3600/14400/86400s).
2. **In-memory aggregation**: `TradingPriceStreamService.aggregateCandle()` tích lũy ticks trong 6 interval, broadcast qua Socket.IO (không ghi DB).

### Cron jobs liên quan (để monitor)

- `MarketReadModelReconciliationService.@Cron(EVERY_30_MINUTES)` — so sánh row count core `trades` vs `read_market_*` → log lag.
- `MarketReadModelMetricsCollectorService.@Cron(EVERY_5_MINUTES)` — gọi reconciliation + emit Prometheus gauges.
- `ReconciliationScheduler.@Cron(EVERY_MINUTE) reconcileOhlcv()` — so `SUM(trades.amount)` vs `SUM(read_market_ohlcv.volume)` cho 4 interval.

### Khi nào cần bật TimescaleDB

- Khi `timescale-benchmark.service.ts` recommend `'timescale'` (cần timescale thắng postgres 2:1 trên benchmark).
- Hiện benchmark **default = `'postgres'`** ("PostgreSQL sufficient...") → đánh giá sau.
- Khi bật: phải sửa `app.module.ts` (thêm `DatabaseProvidersModule` vào `imports`), chạy SQL migration manual `1800000001006-EnableTimescaleHypertable.sql`.

### Env vars

```env
MARKET_TS_ENABLED=false                    # master switch
MARKET_READ_SOURCE=postgres                # postgres | timescale
MARKET_TS_HOST=                            # fallback CORE_DB_HOST
MARKET_TS_PORT=5432
MARKET_TS_USERNAME=                        # fallback CORE_DB_USERNAME
MARKET_TS_PASSWORD=                        # fallback CORE_DB_PASSWORD
MARKET_TS_DB=                              # fallback CORE_DB_NAME
MARKET_TS_TIMESCALE_ENABLED=false          # bật extension + hypertable
MARKET_TS_RETENTION_ENABLED=false
MARKET_TS_COMPRESSION_ENABLED=false
```

### Tài liệu liên quan

- `src/db/db.provider.ts` — provider `MARKET_TS_DB` (TimescaleDB read store, bật qua `MARKET_TS_ENABLED`).
- `src/db/schema/read-models.ts` — schema các bảng projection (`read_market_*`, `read_onchain_deposits`).
- `src/modules/markets/` — read API + reconciliation.
- `drizzle/` — migration do drizzle-kit sinh (thay cho `src/migrations/` cũ).
- `docker/docker-compose.infrastructure.yml` — `timescaledb` service dưới profile `timescale`.

---

## Bật / tắt qua Docker profiles

Tất cả 4 service đều có script trong `package.json` (cập nhật 2026-09-10):

```bash
# Development (luôn chạy postgres + redis):
npm run docker:infra:up

# Staging — chỉ chạy core (postgres + redis):
npm run docker:staging:up

# Staging — thêm từng optional:
npm run docker:infra:up:all
npm run docker:infra:up:all
npm run docker:infra:up:all
npm run docker:infra:up:all       # tất cả 3

# Reset sạch (XÓA DATA):
npm run docker:infra:down:volumes
```

> Add profile idempotent — chạy lại với profile khác chỉ thêm service mới, không touch service đang chạy. Xem [`docs/DOCKER_SETUP.md`](DOCKER_SETUP.md).

---

## Ma trận: Service × Use case

| Service | Cache | Pub/Sub | Lock | Queue | Audit | Time-series | Event bus (ngoài) |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Redis** | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| **Kafka** | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| **ClickHouse** | ❌ | ❌ | ❌ | ❌ | ✅ (chưa wire) | ❌ | ❌ |
| **TimescaleDB** | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ (chưa wire) | ❌ |

---

## Quy tắc chung khi thêm code mới

1. **Outbox-first**: Muốn emit event → `OutboxAppender.append(em, …)` trong cùng business tx. KHÔNG gọi Kafka/Redis publish trực tiếp từ domain code.
2. **Idempotency**: Mọi command có retry phải truyền `dedupeKey` cho outbox; mọi cache write phải có TTL.
3. **Feature flags**: Bật service mới = flip env flag (`ANALYTICS_ENABLED`, `MARKET_TS_ENABLED`, `EVENT_PUBLISHER_DRIVER=kafka`). Đừng assume service luôn available.
4. **Source of truth**: Postgres luôn là source of truth. Redis/Kafka/Timescale là derived state. ClickHouse là audit copy.
5. **Profile isolation**: Dev chỉ chạy core services; staging full stack mới thấy được toàn bộ flow.

---

## Tóm tắt một câu

> **Redis** chạy luôn (cache/lock/queue/pubsub). **Kafka** là optional event bus sau Outbox (default noop, cần cho downstream ngoài app). **ClickHouse** = audit log từ Outbox (module có nhưng chưa wire). **TimescaleDB** = time-series read store cho OHLCV/ticker (wiring có nhưng chưa import vào AppModule). Cả 4 đều optional trừ Redis — trading core chạy đầy đủ chỉ với Postgres + Redis.
