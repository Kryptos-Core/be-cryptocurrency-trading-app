# Full architecture rollout

> Last reviewed: 2026-09-07 — verified against `src/common/outbox/`, `src/common/integration-events/`, `src/modules/blockchain/deposit-watcher/`, `src/migrations/1800000001007-CreateBlockchainTablesAndFixEventType.ts`, `src/migrations/1800000001011-CreateDepositWatcherCursors.ts`, `src/migrations/1800000001014-AddFraudRiskFlagsAndThresholds.ts`, `src/migrations/1800000001018-CreateAdminWalletAdjustmentsPostgres.ts`, `src/migrations/1800000001019-CreateAiAssistantTables.ts`, `src/migrations/1800000001020-AddOutboxDlqRetryCounter.ts`.

Checklist và ghi chép **cross-cutting**: UoW, transactional outbox + relay, read model, worker pool — bổ sung cho [ARCHITECTURE.md](./ARCHITECTURE.md).

## Platform building blocks

| Piece | Location |
|-------|----------|
| Integration event names | [`src/common/integration-events/integration-event-catalog.ts`](../src/common/integration-events/integration-event-catalog.ts) |
| Read model projector contract | [`src/common/read-model/read-model-projector.port.ts`](../src/common/read-model/read-model-projector.port.ts) |
| Worker pool task registry | [`src/common/worker-pool/worker-pool.registry.ts`](../src/common/worker-pool/worker-pool.registry.ts) |
| UoW | [`src/common/unit-of-work/`](../src/common/unit-of-work/) |
| Outbox + relay | [`src/common/outbox/`](../src/common/outbox/) |
| Application bus | [`src/common/application-bus/application-bus.service.ts`](../src/common/application-bus/application-bus.service.ts) (`executeCommand` / `executeQuery`) |
| HTTP span attributes | [`TelemetryContextInterceptor`](../src/common/interceptors/telemetry-context.interceptor.ts) |
| Module import boundaries | `npm run lint:boundaries` |
| Direct `dataSource.transaction` guard | `npm run lint:uow` |
| Env keys audit | `npm run audit:config` (`scripts/audit-config-keys.mjs`) |

## Orders ↔ Matching decoupling

Orders must not import `modules/matching/application/**`. Use [`ORDER_MATCHING_GATEWAY`](../src/modules/orders/domain/ports/order-matching-gateway.port.ts) implemented by [`OrderMatchingGatewayAdapter`](../src/modules/matching/infrastructure/adapters/order-matching-gateway.adapter.ts).

## Module dependency direction

Ưu tiên hướng phụ thuộc **domain nặng → adapter nhẹ**; kiểm tra bằng `npm run lint:boundaries` (allowlist trong script nếu cần).

## Decimal / base-unit helpers

[`src/common/utils/base-units.ts`](../src/common/utils/base-units.ts) — dùng chung matching, orders, module mới.

## Blockchain — on-chain deposits (UoW + outbox)

`submitDeposit` và nhánh xác nhận của `settleDepositByTxId` ghi on-chain row, credit ví (nếu có), và một dòng **`integration_outbox`** trong **một** `UnitOfWork.run`. Credit ví: `WalletsService.applyTransaction(..., joinTransaction)`.

| Outbox `event_type` | When |
|---------------------|------|
| `OnchainDeposit.Submitted@v1` | Sau `submitDeposit` thành công (payload có `settled` nếu tx chain đã confirmed). |
| `OnchainDeposit.Settled@v1` | Sau `settleDepositByTxId` hoàn tất xác nhận chain + ledger. |

Catalog: [`integration-event-catalog.ts`](../src/common/integration-events/integration-event-catalog.ts).

### Outbox relay

[`OutboxRelayService`](../src/common/outbox/outbox-relay.service.ts) đọc `integration_outbox` và gọi [`OutboxIntegrationSyncService.dispatchRow`](../src/common/outbox/outbox-integration-sync.service.ts) — **không** dùng CQRS `EventBus` cho đường giao này. Mỗi lần lặp (tối đa 50): **một transaction / tối đa một dòng** (`take(1)`), lock **`pessimistic_write` + `skip_locked`**, `event_type` trong allow-list ([`outbox-relay-supported-event-types.ts`](../src/common/outbox/outbox-relay-supported-event-types.ts)).

- **`published_at`**: chỉ set sau khi `dispatchRow` hoàn tất không throw (read model + notification trên **cùng `EntityManager`** với cập nhật outbox). Lỗi → rollback → row vẫn unpublished.
- **Lỗi giữa batch**: các dòng đã commit vẫn published; cùng một `flushOnce` **dừng** lặp tiếp; lần flush sau retry.
- **Bounded DLQ retry**: cột `integration_outbox.dlq_retry_count` (migration `1800000001020-AddOutboxDlqRetryCounter.ts`) được atomic increment mỗi lần reset dead-letter. SQL guard `COALESCE(dlq_retry_count, 0) < :max` (max = `EVENT_OUTBOX_DLQ_MAX_RETRIES`, default 3) đảm bảo poisoned message không churn vô hạn. Khi budget cạn, relay tăng metric `outbox_relay_dlq_retry_skipped_total{event_type=…}` + log warn; row nằm yên trong dead-letter state cho đến khi operator replay thủ công qua `POST /admin/outbox/{id}/replay`.
- **Idempotent producer** (mục §9 trong [`kafka-kraft.md`](kafka-kraft.md)): `KAFKA_PRODUCER_IDEMPOTENT=true`, `KAFKA_PRODUCER_MAX_IN_FLIGHT=1`, `acks=-1` (forced by kafkajs khi idempotent=true).

### Read model `read_onchain_deposits`

PK **`tx_id`**. `Submitted@v1` tạo/cập nhật baseline; `Settled@v1` merge settlement. Migration hiện **không** có `UNIQUE (chain, tx_hash)` — chỉ thêm khi invariant nghiệp vụ thật sự cần.

### Query flag

**`READ_MODEL_ONCHAIN_DEPOSITS=true`**: listing deposit user merge `read_onchain_deposits` + các type khác từ `onchain_transactions` ([`ReadOnchainUserTransactionsQueryService`](../src/modules/blockchain/infrastructure/queries/read-onchain-user-transactions.query.service.ts)). Tắt flag → SQL legacy.

### Notifications

**`notification_id` = `id` dòng outbox**. Insert idempotent (duplicate PK coi là OK) trong cùng transaction dispatch.

## Blockchain deposit watcher (cursor-based)

Thay thế cho polling cũ (theo block height):

- `deposit_watcher_cursors` (migration `1800000001011-CreateDepositWatcherCursors.ts`) — `(chain, address, last_block, last_log_index, updated_at)`. Resume idempotent từ cursor sau restart.
- `onchain_tx_log_index` (migration `1800000001007-CreateBlockchainTablesAndFixEventType.ts`) — `(chain, tx_hash)` UNIQUE. Đánh dấu tx đã xử lý → không insert lại.
- Scheduler: `BlockchainDepositWatcherScheduler` đọc interval từ runtime setting `system_config_ops.scheduler.interval_ms`.
- UoW + outbox: mỗi deposit detected ghi 1 row `onchain_transactions` + outbox `OnchainDeposit.Submitted@v1` trong cùng transaction (xem mục trên).

## Fraud & risk flags (1800000001014)

Migration `1800000001014-AddFraudRiskFlagsAndThresholds.ts` thêm:

- Bảng `fraud_risk_flags` — đánh dấu user có hành vi đáng ngờ (`high_velocity_deposit`, `unusual_withdrawal_pattern`, ...).
- Bảng `fraud_risk_thresholds` — runtime threshold cho từng rule, override qua `system-config` (category `OPS` hoặc riêng).
- Khi trigger → `UsersService` flag user + notify admin.

## Admin wallet adjustments (1800000001018)

Migration `1800000001018-CreateAdminWalletAdjustmentsPostgres.ts` thêm bảng `admin_wallet_adjustments`:

- Audit trail cho mọi manual balance correction (ADMIN/RISK_OFFICER + permission `wallets:admin_adjust`).
- Mỗi adjustment ghi 1 row ledger tương ứng (`wallet_ledger.ref_type = 'ADMIN_ADJUSTMENT'`) + outbox event để audit + notification.
- Endpoint: `POST /api/v1/wallets/admin-adjustments` (chỉ ADMIN), `GET /api/v1/wallets/admin-adjustments?userId=...&from=...&to=...` (ADMIN/RISK_OFFICER).

## AI Assistant (1800000001019)

Migration `1800000001019-CreateAiAssistantTables.ts` thêm:

- `ai_assistant_conversations` — `(id, user_id, title, created_at, updated_at, archived_at)`.
- `ai_assistant_messages` — `(id, conversation_id, role, content, prompt_tokens, completion_tokens, model, latency_ms, error_code)`.
- `ai_assistant_rate_limits` — per-user override (`user_id, rate_per_min, daily_token_budget`).
- Mặc định rate/budget lấy từ runtime settings (`ai_assistant.default_rate_per_min`, `ai_assistant.default_daily_budget`) hoặc env (`VILAO_RATE_LIMIT_PER_USER_PER_MIN`, `VILAO_DAILY_TOKEN_BUDGET_PER_USER`).

## Outbox DLQ retry counter (1800000001020)

Migration `1800000001020-AddOutboxDlqRetryCounter.ts` thêm cột `integration_outbox.dlq_retry_count` (default 0). Bounded retry ở §Outbox relay trên.

## Treasury E2E config (DB-first)

Module `treasury-e2e-config` cung cấp UI cho `FINANCE_MANAGER` / `ADMIN`:

- Bảng `treasury_e2e_configs` — `(id, env, name, status, archived_at, created_by_user_id, ...)`. Chỉ 1 row ACTIVE per `(env)`.
- Bảng `treasury_e2e_config_steps` — 1 row cho mỗi step (deposit, auto-withdraw, manual-withdraw, sweep, reconcile).
- Bảng `treasury_e2e_config_accounts` — `(config_id, role, identity_user_id | encrypted_secret, ...)`. Runner bootstrap Nest application context, đọc trực tiếp từ repository (không qua HTTP endpoint public).
- Identity-based minting: chọn `trader_user_id` / `risk_user_id` → backend mint short-lived JWT runtime. `encrypted_secrets` chỉ còn là fallback legacy.
- Permission: `treasury_e2e_configs:manage` / `TREASURY_E2E_CONFIGS_MANAGE`.
- Migration: `1800000001000-CreateTreasuryE2EConfigTable.ts` + `1800000001001-AddArchivedAtToTreasuryE2EConfig.ts`.

Plan + deviation notes: [`TREASURY_E2E_CONFIG_DB_UI_PLAN.md`](TREASURY_E2E_CONFIG_DB_UI_PLAN.md).
