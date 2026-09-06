# Bounded contexts (BE)

> Last reviewed: 2026-09-07 — verified against `src/modules/` (28 modules), `src/app.module.ts`.

| Context | Nest module | Owns (examples) | Public surface |
|--------|-------------|-----------------|----------------|
| Identity & access | `auth`, `users` | users, sessions, tokens, profile, security change requests, avatar | DTOs, use-cases, ports |
| Markets | `markets` | market pairs, tickers, OHLC (cache + Timescale read), reconciliation | `MARKET_REPOSITORY`, queries, read model |
| Trading & matching | `orders`, `matching`, `trading` | orders, order book, trades, public WebSocket gateway, price stream | use-cases, queue contracts, gateways |
| Wallets & ledger | `wallets`, `managed-wallets` | balances, ledger entries, hot wallet UI, admin adjustments | wallet ports |
| Blockchain | `blockchain`, `blockchain/deposit-watcher`, `binance-rest`, `binance-proxy`, `price-oracle`, `exchange`, `user-binance-credentials` | linked wallets, on-chain tx, deposit watcher cursor, withdrawals, per-user Binance API keys | public barrel + AES-256-GCM credential storage |
| Treasury | `treasury`, `treasury-e2e-config` | main wallets, operations, E2E config DB+UI | treasury ports, admin UI |
| Payments & fiat | `deposits`, `payment-config` | fiat deposits, method configs, PayOS resolver | use-cases |
| Platform config | `system-config`, `currencies`, `exchange-rate` | runtime settings (DB → Redis → .env), exchange rates, fraud risk flags | repositories / use-cases / runtime API |
| Notifications | `notifications` | user notifications, FCM tokens, withdrawal notification types | repository port |
| Operations | `market-maker`, `metadata`, `dashboard` | market maker config, app metadata, ops dashboard | admin controllers |
| AI assistant | `ai-assistant` | Vilao LLM chat, per-user rate limit + daily token budget, conversation/messages persistence | `/api/v1/ai-assistant/*` (user) + `/api/v1/ai-assistant/rate-limit` (admin) |
| Adapters | `redis` | external I/O only (Redis singleton) | **no domain** — infrastructure |
| Health | `src/health` | `/api/v1/health`, `/api/v1/health/ready`, Bull Board at `/admin/queues` (ADMIN) | — |

**ACL rule:** Tránh `modules/A` import trực tiếp `modules/B/application/**/*.ts` (service/use-case). Ưu tiên **port**, **DTO**, hoặc **integration event** (relay từ bảng `integration_outbox`). Kiểm tra cục bộ: `npm run lint:boundaries` (xem [ARCHITECTURE.md](ARCHITECTURE.md)).

**Special sensitive zones:** `matching`, `orders`, `treasury`, `treasury-e2e-config`, `wallets`, `blockchain`, `blockchain/deposit-watcher`, `user-binance-credentials`, `auth`, `system-config` — xem [security-zones.md](security-zones.md) cho quy trình review + risk-note.

## Chi tiết bổ sung

### `ai-assistant` (2026-09-07)

- **Domain**: Vilao LLM (OpenAI-compatible) — chat completion, embeddings, fast model.
- **Storage**: `ai_assistant_conversations` + `ai_assistant_messages` + `ai_assistant_rate_limits` (migration `1800000001019-CreateAiAssistantTables.ts`).
- **Rate / budget**: per-user + per-day. Mirror runtime setting (`ai_assistant.default_rate_per_min`, `ai_assistant.default_daily_budget`); override per-user qua bảng `ai_assistant_rate_limits`.
- **Không gọi Vilao từ critical path** (matching/orders/treasury/blockchain). Tất cả call đều đi qua `AiAssistantService.chat(prompt)` có guard.

### `treasury-e2e-config` (2026-09-07)

- **Domain**: cấu hình E2E cho `treasury:e2e` runner (DB-first, identity-based minting).
- **Storage**: `treasury_e2e_configs` + `treasury_e2e_config_steps` + `treasury_e2e_config_accounts` (migration `1800000001000-CreateTreasuryE2EConfigTable.ts` + `1800000001001-AddArchivedAtToTreasuryE2EConfig.ts`).
- **Permission**: `treasury_e2e_configs:manage` / `TREASURY_E2E_CONFIGS_MANAGE` (FINANCE_MANAGER / ADMIN).
- **Runner**: bootstrap Nest application context, đọc trực tiếp từ repository (không qua HTTP endpoint public).

### `blockchain/deposit-watcher` (2026-09-07)

- **Domain**: cursor-based polling cho on-chain deposit (thay cho legacy poll từ genesis).
- **Storage**: `deposit_watcher_cursors` + `onchain_tx_log_index` (migration `1800000001011-CreateDepositWatcherCursors.ts` + `1800000001007-CreateBlockchainTablesAndFixEventType.ts`).
- **Scheduler**: interval từ runtime setting `system_config_ops.scheduler.interval_ms`.

### `system-config` (2026-09-07)

- **Domain**: runtime config với thứ tự ưu tiên **DB → Redis cache → env → default**.
- **API**: `GET/PATCH /api/v1/system-configs/runtime/:category`.
- **Migration thêm enum category**: `1700000002000-AddAuthSecurityCategoryToSystemConfigs.ts` (pattern chuẩn cho ALTER TYPE ngoài transaction).

## Module counts

| Loại | Số | Ghi chú |
|---|---|---|
| Total modules | 28 | Tăng từ 25 (đã có `ai-assistant`, `treasury-e2e-config`, `blockchain/deposit-watcher` thành module/sub-folder độc lập) |
| Clean Architecture | `auth`, `orders` | Domain + Application + Infrastructure + Presentation tách biệt |
| Hybrid | `users`, `wallets`, `markets`, `treasury`, … | Đang dần tách lớp `application/queries` |
| Adapters (no domain) | `redis` | Infrastructure-only |
| Sensitive (CRITICAL) | `matching`, `orders`, `treasury`, `treasury-e2e-config`, `wallets`, `blockchain` | Risk-note bắt buộc trước khi sửa |
| Sensitive (HIGH) | `user-binance-credentials`, `auth`, `payment-config`, `deposits`, `system-config` | Review Tech Lead + Senior |
