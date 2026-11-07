# Cách sử dụng Redis - Dự án hiện tại

> Last reviewed: 2026-09-07

Redis dùng cho **cache**, **pub/sub**, **distributed lock** (khớp lệnh theo cặp, relay outbox), **Bull queue** (transactional outbox + DLQ), **runtime config cache** (`system-config`) và **AI assistant rate limit / daily budget**. Chi tiết triển khai: xem `RedisService`, module `matching`, `OutboxRelayService`, `system-config`, `ai-assistant`.

## Biến môi trường

```env
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASSWORD=   # trong docker/docker-compose.infrastructure.development.yml Redis chạy với requirepass nếu set
REDIS_DB=0
REDIS_TLS=        # bật nếu Redis đi qua TLS termination (prod)
```

Giá trị mẫu đầy đủ nằm trong [`.env.development.example`](../.env.development.example) (và các file `.env.*.example` khác) ở root backend. Xem thêm [ENV_CONFIG_USAGE.md](ENV_CONFIG_USAGE.md).

## Chạy Redis (và PostgreSQL) bằng Docker

Từ thư mục `be-cryptocurrency-trading-app`, dev mặc định dùng `.env.development`:

```bash
npm run docker:infra:up         # PostgreSQL + Redis
```

> Bật thêm profile (Kafka / ClickHouse / TimescaleDB) bằng `docker compose --profile <name> up -d` — xem [`docs/DOCKER_SETUP.md`](DOCKER_SETUP.md).

> `docker:infra:up:redis` đã bỏ — chạy `docker:infra:up` (đã bao gồm Redis trong profile mặc định).

## Thực hành

- Đặt **TTL** cho key cache tạm.
- **Invalidate** cache khi dữ liệu nguồn thay đổi.
- Không log chuỗi chứa mật khẩu Redis.
- Với key chứa PII (session, address), dùng `EXPIRE` ngắn (<24h) và invalidate thủ công khi user logout / unlink wallet.
- Không dùng Redis làm nguồn sự thật — Postgres vẫn là source of truth.

Tài liệu liên quan: [README.md](../README.md) (hạ tầng), [ARCHITECTURE.md](ARCHITECTURE.md), module **matching** (lock khớp lệnh).

## Key bổ sung (theo module)

- **Đăng nhập WalletConnect công khai:** prefix `wc:auth:session:{sessionId}` — TTL ~5 phút; lưu `wcUri`, message, `status`, `address`, `signature` khi có. Chi tiết luồng: **[WALLETCONNECT.md](WALLETCONNECT.md)**.

- **Matching Engine — Redis lock:** prefix `matching:lock:{pairId}` — TTL 10s, giá trị là hex token ngẫu nhiên; xóa atomic bằng Lua script (chỉ DEL nếu value khớp). Chi tiết: `matching/matching.service.ts`.

- **Circuit Breaker:** hai prefix per pair:
  - `circuit:halt:{pairId}` — tồn tại khi pair đang bị halt; TTL = `haltDurationSec` (cấu hình). Giá trị là JSON `{ triggeredAt, referencePrice, currentPrice }`. Admin xóa thủ công bằng `resumeTrading()`.
  - `circuit:price:{pairId}` — giá tham chiếu đầu cửa sổ rolling; TTL = `windowSec`. Dùng để phát hiện biến động giá vượt ngưỡng.
  - Chi tiết: `matching/circuit-breaker.service.ts`.

- **Idempotency key đặt lệnh:** prefix `order:idempotency:{userId}:{key}` — TTL 24h; lưu snapshot JSON của Order để tránh tạo lệnh trùng. Chi tiết: `orders/orders.service.ts`.

- **Outbox relay — distributed lock:** `outbox:relay:lock` — một instance drain hiệu quả; TTL trong `outbox-relay.service.ts`. Semantics relay: [ARCHITECTURE_FULL_ROLLOUT.md](ARCHITECTURE_FULL_ROLLOUT.md).

- **Outbox DLQ retry counter:** `outbox:dlq:{eventType}` — INCR mỗi lần gửi fail vượt bounded retry; metric cho ops dashboard.

- **Runtime config cache (`system-config`):** prefix `system-config:{key}` — TTL mặc định 60s; cache DB-first config (`category`, `key`, `value`, `isActive`). Khi admin update → publish Redis pub/sub channel `system-config:invalidate` để các instance reload. Pattern fallback: nếu Redis miss → query DB + warm cache. Disable cache qua flag `SYSTEM_CONFIG_CACHE_ENABLED=false`. Chi tiết: `src/system-config/`.

- **AI Assistant — rate limit:** `ai:rl:{userId}` — TTL = `AI_RATE_LIMIT_WINDOW_SEC`, đếm số request; trả 429 nếu vượt. Window trượt, dùng `INCR` + `EXPIRE`. Chi tiết: `src/ai-assistant/`.

- **AI Assistant — daily token budget:** `ai:budget:{userId}:{yyyymmdd}` — TTL 25h; track `tokens_used`; vượt `AI_DAILY_TOKEN_BUDGET` thì block request. Reset tự động khi TTL trôi qua. Chi tiết: `src/ai-assistant/`.

- **Treasury E2E config cache:** `treasury-e2e:cfg:{env}` — TTL 30s, cache DB row đang `ACTIVE`; tự reload khi admin update (qua Redis pub/sub channel `treasury-e2e:invalidate`). Chi tiết: `src/treasury-e2e-config/`.

- **Blockchain deposit watcher — cursor cache:** `deposit-watcher:cursor:{chain}` — JSON `{ blockNumber, processedAt }`; nếu drift so với Postgres state thì warn. Worker pull từ TronScan/Etherscan, update Postgres `read_onchain_deposits` + bump cursor. Chi tiết: `src/blockchain/deposit-watcher/`.

- **Fraud & risk flags hot cache:** `risk:flag:{userId}` — TTL 5 phút, cache flag từ `system-config` (category `risk`, key `user.{userId}.fraud_score`); nếu user bị flag thì request trả 403. Chi tiết: `src/system-config/`, integration middleware trong `src/common/guards/`.

- **Wallet Redis cache (balance snapshot):** prefix `wallet:balance:{userId}:{currencyId}` — TTL 30s; cache balance đã reconcile. Invalidate qua Redis pub/sub channel `wallet:update` khi ledger ghi. Chi tiết: `src/wallets/`.

## Pub/Sub channels (publish → subscribe)

| Channel | Publisher | Subscribers | Mục đích |
|---|---|---|---|
| `system-config:invalidate` | Admin update / TTL hết | Tất cả app instances | Reload cache `system-config` ngay lập tức |
| `treasury-e2e:invalidate` | Admin update | Tất cả app instances | Reload `treasury-e2e:cfg:{env}` cache |
| `wallet:update` | Ledger writes | Matching engine, balance endpoints | Invalidate wallet balance cache |
| `outbox:dlq` | OutboxRelayService | Ops alert / dashboard | Bounded-retry đã cạn, cần manual replay |

Các channel được đăng ký qua `RedisPubSubService.subscribe(channel, handler)`. Mỗi handler phải idempotent vì Redis pub/sub là at-most-once.

## Cleanup patterns

- **Crash recovery:** nếu process giữ lock chết, lock tự expire theo TTL. Không cần cleanup thủ công.
- **Stale cursor:** `deposit-watcher:cursor:{chain}` có thể drift nếu restart không đúng cách; verify bằng script `tools/replay-deposit-cursor.ts` (sắp bổ sung).
- **Hot key trong DLQ counter:** nếu `outbox:dlq:{eventType}` tăng liên tục → check upstream Kafka producer, không retry tự động — escalate lên on-call.
