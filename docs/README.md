# Tài liệu — be-cryptocurrency-trading-app

> Last reviewed: 2026-11-11 — verified against `package.json`, `docker/.env.fresh.development.example`, `docker/.env.fresh.staging.example`, `.env.development.example`, `src/modules/`, `src/db/schema/`, `drizzle/`, `src/common/`, `docker/docker-compose.infrastructure.yml`, `docker/docker-compose.app.yml`.
>
> Phạm vi: repo NestJS backend (`be-cryptocurrency-trading-app`). Team BE dùng repo này làm workspace độc lập (xem `.claude/AGENTS.md`); FE Flutter (`fe-cryptocurrency-trading-app`) là repo riêng.

## Onboarding

| File | Mục đích |
|------|---------|
| [`README.md`](../README.md) | Stack, scripts, env var map nhanh, seed accounts. |
| [`docs/onboarding/day-1-setup.md`](onboarding/day-1-setup.md) | Clone → `docker:infra:up` → `npm install` → `db:migrate` → `db:seed` → `dev`. |
| [`docs/onboarding/ai-assisted-dev.md`](onboarding/ai-assisted-dev.md) | Cursor / Claude Code workflow; sensitive-zone protocol. |
| [`docs/onboarding/ecc-commands-quick-ref.md`](onboarding/ecc-commands-quick-ref.md) | Slash commands ECC + quality checklist copy vào PR. |

## Architecture & Coding Style

| File | Mục đích |
|------|---------|
| [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) | Outbox relay, CQRS bus, UoW, read model, ranh giới module, runtime settings. |
| [`docs/ARCHITECTURE_FULL_ROLLOUT.md`](ARCHITECTURE_FULL_ROLLOUT.md) | `published_at`, `skip_locked`, on-chain deposits read path, notification idempotent, outbox DLQ retry. |
| [`docs/DDD_ARCHITECTURE.md`](DDD_ARCHITECTURE.md) | Hybrid DDD + Clean Architecture: layers, patterns, port/aggregate/event/UnitOfWork/Outbox/CQRS. |
| [`docs/bounded-contexts.md`](bounded-contexts.md) | Bảng bounded contexts ↔ Nest module (27 modules). |
| [`docs/ubiquitous-language.md`](ubiquitous-language.md) | Thuật ngữ trading / outbox / read model / UoW. |
| [`docs/DATA_ACCESS_PATTERNS.md`](DATA_ACCESS_PATTERNS.md) | Repository + Drizzle + Raw SQL; `TransactionContext`; builder/raw matrix; transaction placement. |
| [`docs/BASE_REPOSITORY_USAGE.md`](BASE_REPOSITORY_USAGE.md) | Mẫu repository hiện tại (Drizzle query builder + raw SQL). |
| [`docs/DRIZZLE_MIGRATION.md`](DRIZZLE_MIGRATION.md) | Mapping entity → table, quy ước kiểu dữ liệu, quyết định giữ raw SQL, migration workflow. |
| [`docs/REDIS_USAGE.md`](REDIS_USAGE.md) | Cache, lock khớp lệnh, lock relay outbox, idempotency, WC session, circuit breaker. |
| [`docs/worker-pool-inventory.md`](worker-pool-inventory.md) | Piscina tasks CPU-bound; matching single-thread; outbox scale consumers. |
| [`docs/ALGORITHMS_AUDIT.md`](ALGORITHMS_AUDIT.md) | Audit 6 nhóm thuật toán: matching, OHLC, indicators, risk, consistency, security. |
| [`docs/MOCK_DATA_AUDIT.md`](MOCK_DATA_AUDIT.md) | Audit seed + mock exchange; flag nguy hiểm cho production. |
| `.claude/AGENTS.md`, `.claude/CLAUDE.md`, `CONTRIBUTING-RULES.md` (nếu có) | AI workflow, conventions, PR process. Slash commands: `.cursor/commands/` và `.claude/commands/`. |

## Configuration & Environment

| File | Mục đích |
|------|---------|
| [`docs/ENV.md`](ENV.md) | **Bảng biến môi trường đầy đủ** — nguồn: `docker/.env.fresh.development.example` + `docker/.env.fresh.staging.example` + `.env.development.example`. Phân loại bắt buộc/tùy chọn + giá trị hợp lệ. |
| [`docs/ENV_CONFIG_USAGE.md`](ENV_CONFIG_USAGE.md) | Chi tiết cách dùng từng nhóm env var (CORE_DB, MARKET_TS, EVENT_OUTBOX, KAFKA, matching, exchange, on-chain, encryption, SMTP, Firebase, VILAO AI, safety flags). |
| [`docs/KAFKA_LOCAL_DEV_LIFECYCLE.md`](KAFKA_LOCAL_DEV_LIFECYCLE.md) | Logic Kafka hiện tại (KRaft + producer idempotent + bounded DLQ retry), timeline thay đổi từ lần đầu implement đến 2026-09-07, vì sao tắt/bật Docker trước đây làm Kafka không recover và giờ chạy bình thường, runbook cleanup / stop / start / bật driver. |
| [`docs/kafka-kraft.md`](kafka-kraft.md) | Cấu hình KRaft combined mode (KIP-500), verification, recovery, rollback sang ZK, idempotent producer + bounded DLQ retry (mục §9). |
| [`docs/WALLETCONNECT.md`](WALLETCONNECT.md) | WC v2 / Reown, route REST, SignClient singleton + mutex, NTP, env whitelist, scale ngang. |
| [`docs/BINANCE_TESTNET_SETUP.md`](BINANCE_TESTNET_SETUP.md) | Testnet config + endpoint đồng bộ thủ công. |
| [`docs/PROFILE_AVATAR_SECURITY_REVIEW.md`](PROFILE_AVATAR_SECURITY_REVIEW.md) | Cloudinary avatar + security change request workflow. |
| [`docs/vilao.ai/VilaoLLM.md`](vilao.ai/VilaoLLM.md) | Vilao AI (LLM provider) — endpoints, models, examples. |
| [`docs/vilao.ai/VilaoPAT.md`](vilao.ai/VilaoPAT.md) | Vilao AI v2 API + PAT scope (containers/vms/llm/wallet). |

## Deployment & Operations

| File | Mục đích |
|------|---------|
| [`docs/DEPLOY-VPS-DEV.md`](DEPLOY-VPS-DEV.md) | Hướng dẫn deploy lên VPS Ubuntu 24.04 + Cloudflare Tunnel (`maxnoah.io.vn`). |
| [`docs/DOCKER_LOCAL_DEV_DEPLOY.md`](DOCKER_LOCAL_DEV_DEPLOY.md) | **Deploy Docker local development** — bật stack, generate SQL từ Drizzle, apply migration, seed data (verify end-to-end 2026-11-11). |
| [`docs/MIGRATION_CHECKLIST.md`](MIGRATION_CHECKLIST.md) | Bring-up checklist trên server mới (Postgres + Kafka KRaft + ClickHouse + TimescaleDB). |
| [`docs/SEED-USERS-PROD.md`](SEED-USERS-PROD.md) | Seed users lên production DB (file JSON plaintext, hash bcrypt lúc seed). |
| [`docs/TREASURY_DAILY_RUNBOOK.md`](TREASURY_DAILY_RUNBOOK.md) | Runbook treasury: `treasury:daily` script + Windows Task Scheduler; E2E config DB-first. |
| [`docs/TREASURY_E2E_CONFIG_DB_UI_PLAN.md`](TREASURY_E2E_CONFIG_DB_UI_PLAN.md) | Treasury E2E config — done for core rollout; deviates + remaining hardening. |
| [`docs/archive/2026-07-28-PRODUCTION_SETUP.md`](archive/2026-07-28-PRODUCTION_SETUP.md) | VPS cũ (chiasegpu.vn) + Cloudflare Tunnel — **historical reference**. |
| [`docs/archive/2026-07-28-INFRASTRUCTURE.md`](archive/2026-07-28-INFRASTRUCTURE.md) | Infrastructure plan cũ — superseded, tham khảo lịch sử. |

## Security

| File | Mục đích |
|------|---------|
| [`docs/security-zones.md`](security-zones.md) | Criticality cho từng module + risk review process + invariants (wallet, order state machine, audit, Redis lock). |
| [`docs/SECURITY_INCIDENT_RUNBOOK.md`](SECURITY_INCIDENT_RUNBOOK.md) | Runbook sự cố secret leak 2026-09-07: 5 phases (cầm máu → purge → GitHub → ngăn chặn → post-mortem). |
| [`docs/security/secret-rotation.md`](security/secret-rotation.md) | Chu kỳ rotate secret + dual-key transition cho JWT/encryption + checklist. |
| [`docs/security/incidents/2026-09-07-secret-leak.md`](security/incidents/2026-09-07-secret-leak.md) | Timeline + impact + lesson learned của sự cố leak. |
| [`docs/PROFILE_AVATAR_SECURITY_REVIEW.md`](PROFILE_AVATAR_SECURITY_REVIEW.md) | Cloudinary + security change request (admin/risk officer duyệt email/password change). |

## API Reference (canonical)

| File | Mục đích |
|------|---------|
| [`docs/ERROR_CODES.md`](ERROR_CODES.md) | Danh sách ổn định các mã lỗi `ErrorCode` trong `AppException` (BE ↔ FE contract). Nguồn: `src/common/errors/error-codes.enum.ts`. |
| OpenAPI live | `/api/docs` (Swagger UI, khi `NODE_ENV !== production`) — endpoint + schema cho FE. |

## Reference / Plans (đánh dấu cần review)

Các plan dưới đây lớn, đã superseded một phần. Trước khi dùng, đọc status banner ở đầu file.

| File | Status |
|------|--------|
| [`docs/TREASURY_E2E_CONFIG_DB_UI_PLAN.md`](TREASURY_E2E_CONFIG_DB_UI_PLAN.md) | **Done for core rollout** — DB-first config + UI. Deviation notes ở trên đầu file. |

> **Removed 2026-09-06:** Go services (`market-aggregator`, `matching-engine`,
> `public-ws-gateway`) đã được gỡ khỏi repo. Tất cả tài liệu rollout/roadmap liên
> quan đã được chuyển vào [`archive/2026-09-06-GO_SERVICES_REMOVED/`](archive/2026-09-06-GO_SERVICES_REMOVED/README.md)
> cho mục đích tham khảo lịch sử.

> **Removed 2026-09-07:** Secrets của GCP Firebase Admin SDK + ETH/TRON hot wallets
> + JWT secret + DB passwords + payment provider keys đã từng được commit vào
> lịch sử repo. Toàn bộ incident timeline ở
> [`security/incidents/2026-09-07-secret-leak.md`](security/incidents/2026-09-07-secret-leak.md);
> runbook rotate ở [`SECURITY_INCIDENT_RUNBOOK.md`](SECURITY_INCIDENT_RUNBOOK.md).

## Workflow liên quan FE

| Liên kết | Mô tả |
|---------|-------|
| BE `REOWN_PROJECT_ID` ↔ FE `WALLETCONNECT_PROJECT_ID` | Cùng project Reown Cloud; xem [`WALLETCONNECT.md`](WALLETCONNECT.md) + FE README. |
| BE `ONCHAIN_OPERATOR_MODE` ↔ FE `ONCHAIN_OPERATOR_MODE` | Phải đồng bộ (sandbox ↔ development/testnet; production ↔ mainnet). |
| API contract | OpenAPI `/api/docs`; thay đổi phải báo team FE qua OpenAPI + tài liệu. |
| BE ↔ FE error codes | Bảng ổn định trong [`ERROR_CODES.md`](ERROR_CODES.md) ↔ FE `lib/core/utils/api_error_localizer.dart` + ARB files. |

## Modules nhanh (27 modules)

```
src/modules/
├── auth/                              ✓ Clean Architecture (use-cases + ports)
├── users/                             Hybrid
├── orders/                            ✓ Clean Architecture + CQRS (aggregate pilot)
├── matching/                          ⚠ SENSITIVE — Redis Lua lock, STP, circuit breaker
├── trading/                           WebSocket gateway + price stream (Binance WS)
├── wallets/                           Hybrid
├── user-binance-credentials/          AES-256-GCM credential storage
├── treasury/                          ⚠ SENSITIVE
├── treasury-e2e-config/               DB-first E2E config + admin UI
├── blockchain/                        UoW + outbox for on-chain deposits
├── blockchain/deposit-watcher/         Cursor + on-chain log index
├── deposits/                          Fiat (PayOS) + on-chain deposit router
├── payment-config/                    Active payment method configs (PayOS)
├── managed-wallets/                   Deposit UI hot wallets (tx wallet set)
├── market-maker/                      Spread + market data (Binance)
├── metadata/                          App metadata (changelog, banners)
├── dashboard/                         Ops dashboard data
├── system-config/                     Runtime config (DB → Redis → .env)
├── currencies/                        Currency catalog
├── exchange-rate/                     Multi-source FX + audit log
├── notifications/                     FCM + outbox-driven notifications
├── markets/                           Market pairs, ticker, OHLC
├── binance-rest/                      Adapter — Binance REST signed/unsigned
├── binance-proxy/                     Adapter — Binance proxy endpoints
├── price-oracle/                      Adapter — CoinGecko / price validator
├── exchange/                          Adapter — binance + mock exchange
├── ai-assistant/                      AI Help Desk (Vilao LLM + rate-limit + daily budget)
└── redis/                             Adapter (singleton)

src/common/                            Shared infrastructure (31 sub-folders):
├── application-bus/                   @nestjs/cqrs — ApplicationBusModule
├── outbox/                            Outbox + Bull relay → OutboxIntegrationSyncService
├── unit-of-work/                      UnitOfWork.run — transaction wrapper
├── read-model/                        Read model applier (markets, on-chain)
├── integration-events/                event catalog (canonical envelope)
├── kafka/                             Consumer runner (scaffold)
├── bull-board/                        Bull Board UI at /admin/queues (ADMIN)
├── reconciliation/                    Wallet reconciliation
└── ...
```

Xem chi tiết: [`ARCHITECTURE.md`](ARCHITECTURE.md), [`bounded-contexts.md`](bounded-contexts.md), [`DDD_ARCHITECTURE.md`](DDD_ARCHITECTURE.md).

## Scripts / commands thường dùng

<!-- AUTO-GENERATED:scripts — nguồn: package.json -->
```bash
npm install
npm run docker:infra:up          # PostgreSQL + Redis (dev)
npm run db:migrate               # Drizzle migrations (development)
npm run db:seed:development      # seed users (dev)
npm run dev                      # nest start --watch (dev)
npm run lint                     # Biome
npm run lint:boundaries          # module boundary guard
npm run lint:uow                 # dataSource.transaction guard
npm run lint:all                 # lint + boundaries + depcruise + eda-ddd
npm run audit:config             # audit runtime settings (system_configs whitelist)
npm run treasury:daily           # treasury E2E + health
npm run docker:staging:up        # staging app container (build + up)
npm run docker:staging:migrate   # staging migration trong container
```
<!-- /AUTO-GENERATED:scripts -->

> Repo **không** có script `test` / `test:cov` / `format` / `db:seed` / `db:migrate:prod` /
> `deploy:prod:*`. Bảng đầy đủ nằm ở [`README.md`](../README.md) mục **Scripts quan trọng**.

Xem đầy đủ: [`README.md`](../README.md) mục **Scripts quan trọng**.
