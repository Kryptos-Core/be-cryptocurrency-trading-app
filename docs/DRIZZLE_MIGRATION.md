# Drizzle ORM Migration

> Tài liệu này ghi lại việc chuyển toàn bộ persistence layer từ TypeORM sang
> [Drizzle ORM](https://orm.drizzle.team/), giữ nguyên kiến trúc DDD/EDA của
> dự án (domain layer framework-free, 42 domain ports, Transactional Outbox).
>
> Đọc kèm: [LINTING_RULES.md](./LINTING_RULES.md) · [DDD_ARCHITECTURE.md](./DDD_ARCHITECTURE.md)

## Mục lục

1. [Tóm tắt](#1-tóm-tắt)
2. [Kiến trúc sau migration](#2-kiến-trúc-sau-migration)
3. [Vị trí file](#3-vị-trí-file)
4. [Mapping entity → table](#4-mapping-entity--table)
5. [Quy ước ánh xạ kiểu dữ liệu](#5-quy-ước-ánh-xạ-kiểu-dữ-liệu)
6. [Quyết định giữ raw SQL ở đâu và tại sao](#6-quyết-định-giữ-raw-sql-ở-đâu-và-tại-sao)
7. [TransactionContext](#7-transactioncontext)
8. [Database providers](#8-database-providers)
9. [Migration workflow](#9-migration-workflow)
10. [Health check](#10-health-check)
11. [Điều cần biết khi viết repository mới](#11-điều-cần-biết-khi-viết-repository-mới)

---

## 1. Tóm tắt

| Hạng mục | Trước (TypeORM) | Sau (Drizzle) |
|---|---|---|
| ORM | `typeorm@0.3` + `@nestjs/typeorm@11` | `drizzle-orm` + `drizzle-kit` |
| Entity classes | 40 file trong `src/entities/` | 0 — schema khai báo bằng `pgTable` |
| DI repository | `@InjectRepository(Entity)` | `@Inject(CORE_DB)` + `db` |
| Transaction | `EntityManager` / `DataSource` | `db.transaction()` → `PgTransaction` |
| Migration | 29 file TypeORM migration | `drizzle/0000_baseline.sql` + `0001_*.sql` |
| Schema introspection | `QueryRunner.hasTable()` | Query trực tiếp `information_schema` |
| Health check | `TypeOrmHealthIndicator` | `db.execute(sql\`select 1\`)` |
| Placeholder `?` | Monkey-patch `pg-placeholder-adapter.ts` | Không cần — native `$1` binding |

**Kết quả**: `src/` không còn import `typeorm` hay `@nestjs/typeorm`; `package.json`
không còn dependency của TypeORM.

---

## 2. Kiến trúc sau migration

```mermaid
graph LR
  subgraph domain["domain/ - framework-agnostic"]
    ports["domain/ports/*.port.ts<br/>42 port interface"]
    contracts["contracts.ts<br/>plain record types"]
  end
  subgraph infra["infrastructure/persistence/"]
    impls["Drizzle repository impls"]
    schema["schema.ts per context"]
  end
  subgraph common["src/common/"]
    uow["UnitOfWork<br/>transaction handle"]
  end
  subgraph db["src/db/"]
    dbmod["DatabaseModule<br/>@Global()"]
    core["CORE_DB<br/>NodePgDatabase"]
    ts["MARKET_TS_DB<br/>optional"]
    txctx["transaction-context.ts<br/>DbExecutor / DbTransaction"]
  end
  subgraph outbox["EDA"]
    appender["OutboxAppender"]
    relay["OutboxRelay"]
  end
  ports --> impls
  contracts --> impls
  impls --> core
  impls --> txctx
  appender --> core
  relay --> core
```

**Điểm cốt lõi**: `TransactionContext` là một token **opaque** (`export type TransactionContext = object`).
Domain layer không biết ORM nào; chỉ infrastructure layer biết nó mang handle transaction
thật của Drizzle (`PgTransaction`).

---

## 3. Vị trí file

| Đường dẫn | Vai trò |
|---|---|
| `src/db/schema/` | Schema Drizzle, chia theo bounded context (19 file) |
| `src/db/schema/index.ts` | Barrel export — nguồn `schema` cho provider |
| `src/db/db.provider.ts` | Provider `CORE_DB`, `MARKET_TS_DB`, `ANALYTICS_DB` |
| `src/db/db.module.ts` | `@Global()` module, đăng ký + export providers |
| `src/db/transaction-context.ts` | `DbExecutor`, `DbTransaction`, `getTransaction`, `resolveExecutor` |
| `src/db/drizzle.config.ts` | Config cho `drizzle-kit` (đọc `CORE_DB_*`) |
| `drizzle/` | Migration SQL + snapshot metadata do `drizzle-kit` sinh |
| `src/seed/run-migrations.ts` | Migration runner dùng `drizzle-orm/node-postgres/migrator` |
| `src/seed/run-db-clean.ts` | DB reset dùng `pg` pool trực tiếp, giữ guard `ALLOW_DB_CLEAN` |

---

## 4. Mapping entity → table

Tất cả entity TypeORM cũ đã bị xoá. Bảng dưới đây là nguồn sự thật duy nhất.

### Users & Auth

| Entity TypeORM (đã xoá) | Schema file | Bảng |
|---|---|---|
| `user.entity.ts` | `users.ts` | `users` |
| — | `users.ts` | `user_security_change_requests` |
| `user-binance-credentials.entity.ts` | `users.ts` | `user_binance_credentials` |
| `app-setting.entity.ts` | `users.ts` | `app_settings` |
| `user-notification.entity.ts` | `notifications.ts` | `user_notifications` |

### Wallets

| Entity TypeORM (đã xoá) | Schema file | Bảng |
|---|---|---|
| `wallet.entity.ts` | `wallets.ts` | `wallets` |
| `wallet-ledger.entity.ts` | `wallets.ts` | `wallet_ledger` |
| `admin-wallet-adjustment.entity.ts` | `config.ts` | `admin_wallet_adjustments` |

### Orders & Matching

| Entity TypeORM (đã xoá) | Schema file | Bảng |
|---|---|---|
| `order.entity.ts` | `orders.ts` | `orders` |
| `trade.entity.ts` | `orders.ts` | `trades` |
| `trade-audit-log.entity.ts` | `orders.ts` | `trade_audit_log` |

### Markets & Currencies

| Entity TypeORM (đã xoá) | Schema file | Bảng |
|---|---|---|
| `market-pair.entity.ts` | `markets.ts` | `market_pairs` |
| `currency.entity.ts` | `currencies.ts` | `currencies` |
| `currency-network.entity.ts` | `currencies.ts` | `currency_networks` |

### Treasury

| Entity TypeORM (đã xoá) | Schema file | Bảng |
|---|---|---|
| `managed-wallet.entity.ts` | `treasury.ts` | `managed_wallets` |
| `transaction-wallet.entity.ts` | `treasury.ts` | `transaction_wallets` |
| `treasury-main-wallet.entity.ts` | `treasury.ts` | `treasury_main_wallets` |
| `treasury-operation.entity.ts` | `treasury.ts` | `treasury_operations` |
| `treasury-e2e-config.entity.ts` | `treasury.ts` | `treasury_e2e_configs` |

### Blockchain

| Entity TypeORM (đã xoá) | Schema file | Bảng |
|---|---|---|
| `src/modules/blockchain/entities/*` | `blockchain.ts` | `linked_wallets`, `onchain_transactions`, `deposit_match_requests`, `deposit_watcher_cursors` |

### Deposits

| Entity TypeORM (đã xoá) | Schema file | Bảng |
|---|---|---|
| `deposit.entity.ts` | `deposits.ts` | `deposits` |
| `withdrawal.entity.ts` | `deposits.ts` | `withdrawals` |
| `fiat-deposit.entity.ts` | `deposits.ts` | `fiat_deposits` |

### EDA / Outbox

| Entity TypeORM (đã xoá) | Schema file | Bảng |
|---|---|---|
| `integration-outbox.entity.ts` | `outbox.ts` | `integration_outbox` |
| `processed-integration-event.entity.ts` | `outbox.ts` | `processed_integration_events` |

### Read models (projection)

| Entity TypeORM (đã xoá) | Schema file | Bảng |
|---|---|---|
| `read-market-pair.entity.ts` | `read-models.ts` | `read_market_pairs` |
| `read-market-ticker.entity.ts` | `read-models.ts` | `read_market_tickers` |
| `read-market-trade.entity.ts` | `read-models.ts` | `read_market_trades` |
| `read-market-ohlcv.entity.ts` | `read-models.ts` | `read_market_ohlcv` |
| `read-onchain-deposit.entity.ts` | `read-models.ts` | `read_onchain_deposits` |

### Notifications

| Entity TypeORM (đã xoá) | Schema file | Bảng |
|---|---|---|
| `notification.entity.ts` | `notifications.ts` | `notifications` |

### Config

| Entity TypeORM (đã xoá) | Schema file | Bảng |
|---|---|---|
| `system-config.entity.ts` | `config.ts` | `system_configs` |
| `payment-method-config.entity.ts` | `config.ts` | `payment_method_configs` |
| `market-maker-config.entity.ts` | `config.ts` | `market_maker_configs` |
| `exchange-rate-audit-log.entity.ts` | `config.ts` | `exchange_rate_audit_log` |

### AI Assistant

| Entity TypeORM (đã xoá) | Schema file | Bảng |
|---|---|---|
| `ai-conversation.entity.ts` | `ai-assistant.ts` | `ai_conversations` |
| `ai-message.entity.ts` | `ai-assistant.ts` | `ai_messages` |
| `ai-conversation-doc-chunk.entity.ts` | `ai-assistant.ts` | `ai_conversation_doc_chunks` |

---

## 5. Quy ước ánh xạ kiểu dữ liệu

| Kiểu TypeORM cũ | Kiểu Drizzle | Ghi chú |
|---|---|---|
| `decimal(36,18)` | `numeric(36,18)` | Drizzle trả **string** — khớp convention domain (`Money` là string) |
| `json` | `jsonb` | Hỗ trợ vector search sau này cho `ai_conversation_doc_chunks.embedding` |
| `timestamp` (không TZ) | `timestamp({ withTimezone: false, precision: 3 })` | Giữ đúng `timestamp` không phải `timestamptz` |
| `char(36)` | `varchar(36)` | UUID dạng text |
| `bytea` | `bytea` | Giữ nguyên |
| `bigint` | `bigint({ mode: 'number' })` | `deposit_watcher_cursors.cursor_value` cân nhắc `mode: 'bigint'` nếu vượt \(2^{53}\) |
| `simple-array` (`text[]`) | `text[]` | `user_binance_credentials.permissions` |
| `enum` (21 Postgres enum) | `pgEnum(...)` trong `schema/enums.ts` | Giữ nguyên tên enum Postgres để baseline khớp `pg_dump` |
| `default (JSON_ARRAY())` | `'[]'::jsonb` | MySQL-ism đã được sửa |
| `timestamp with time zone` | `timestamp({ withTimezone: true })` | Chỉ dùng khi cột gốc vốn là `timestamptz` |

---

## 6. Quyết định giữ raw SQL ở đâu và tại sao

Quyết định kiến trúc: **hybrid**.

| Tình huống | Cách làm | Lý do |
|---|---|---|
| CRUD đơn giản (insert / update / select 1 bảng) | Drizzle query builder | Type-safe, tự sinh type từ schema |
| Join + phân trang admin | Drizzle query builder (`with: { ... }` + `count`) | Tránh SQL thủ công cho truy vấn lặp lại |
| `FOR UPDATE` / `FOR UPDATE SKIP LOCKED` | Raw SQL qua `sql\`\`` | Cần kiểm soát chính xác câu lệnh lock |
| `INSERT ... ON CONFLICT DO NOTHING` | Raw SQL qua `sql\`\`` hoặc `.onConflictDoNothing()` | Ràng buộc unique phức tạp |
| `RETURNING` | Raw SQL qua `sql\`\`` | Cần giá trị đã generate ở DB |
| `GROUP BY price + CASE ORDER BY` (order book) | Raw SQL qua `sql\`\`` | Cú pháp không map sang builder |
| Reconciliation / audit queries (9 lệnh) | Raw SQL qua `sql\`\`` | Query đã được verify kỹ, viết lại tăng rủi ro |

**Quy tắc bắt buộc khi viết raw SQL**: dùng **native binding** của `sql` template —
`sql\`... WHERE id = ${id}\`` — tuyệt đối không nối chuỗi. Adapter `?` → `$n` đã bị xoá
vì Drizzle đã sinh sẵn placeholder đúng.

```ts
// ✅ Đúng
await db.execute(sql`SELECT status FROM orders WHERE order_id = ${orderId} LIMIT 1`);

// ❌ Sai — SQL injection
await db.execute(sql`SELECT status FROM orders WHERE order_id = '${orderId}'`);
```

---

## 7. TransactionContext

`TransactionContext` là token opaque đi xuyên domain port:

```ts
// src/common/types/transaction-context.ts
export type TransactionContext = object;
```

Infrastructure layer ép nó về handle transaction thật:

```ts
// src/db/transaction-context.ts
export type DbTransaction = NodePgTransaction<typeof schema, ExtractTablesWithRelations<typeof schema>>;
export type DbExecutor = NodePgDatabase<typeof schema> | DbTransaction;

export function getTransaction(ctx: TransactionContext): DbTransaction {
  return ctx as unknown as DbTransaction;
}

export function resolveExecutor(db: NodePgDatabase<typeof schema>, ctx?: TransactionContext): DbExecutor {
  return ctx ? getTransaction(ctx) : db;
}
```

**Mẫu repository** (nên theo):

```ts
@Injectable()
export class OrderRepositoryImpl implements OrderRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async findById(id: string, ctx?: TransactionContext): Promise<OrderRecord | null> {
    const executor = resolveExecutor(this.db, ctx);
    const [row] = await executor.select().from(orders).where(eq(orders.orderId, id)).limit(1);
    return row ?? null;
  }
}
```

**Policy UoW** (`scripts/check-uow-policy.mjs`): chỉ infrastructure layer được gọi
trực tiếp `this.db.transaction(...)`. Danh sách file được phép nằm trong
`scripts/uow-policy-allowlist.txt`. Application/domain layer phải đi qua `UnitOfWork`.

---

## 8. Database providers

`src/db/db.module.ts` là `@Global()` — không cần import thủ công ở mỗi module.

| Token | Bắt buộc? | Mô tả |
|---|---|---|
| `CORE_DB` | Có | Drizzle instance cho Postgres chính. Luôn có sẵn. |
| `MARKET_TS_DB` | Không | TimescaleDB read store. `null` trừ khi `MARKET_TS_ENABLED` truthy. |
| `ANALYTICS_DB` | Không | Cấu hình ClickHouse. `null` trừ khi `ANALYTICS_ENABLED` truthy. |

Cấu hình kết nối đọc từ `CORE_DB_*`, fallback sang `DB_*`:

```
CORE_DB_HOST, CORE_DB_PORT, CORE_DB_USERNAME, CORE_DB_PASSWORD, CORE_DB_NAME
```

Pool có `statement_timeout: 30_000` và `idle_in_transaction_session_timeout: 30_000`;
`pool.end()` được gọi trong `onApplicationShutdown`.

---

## 9. Migration workflow

### Sinh migration mới

```bash
# 1. Sửa schema trong src/db/schema/
# 2. Sinh SQL + snapshot
npm run db:generate

# 3. Xem file sinh ra trong drizzle/
# 4. Áp dụng
npm run db:migrate
```

### Reset toàn bộ DB

```bash
npm run db:reset     # = db:clean && db:migrate && db:seed
```

`db:clean` dùng `pg` pool trực tiếp và **yêu cầu** `ALLOW_DB_CLEAN` — không có
biến này thì script dừng ngay.

### Baseline

`drizzle/0000_baseline.sql` được sinh bằng `drizzle-kit generate` từ schema đã đối chiếu
với `pg_dump --schema-only` của DB production — bảng, cột, index, enum đều khớp 100%.
Migration cũ 29 file TypeORM đã bị xoá.

### Studio

```bash
npm run db:studio
```

---

## 10. Health check

`src/health/health.controller.ts` dùng Drizzle trực tiếp:

```ts
await this.db.execute(sql`select 1`);
```

Các dependency khác được kiểm tra song song: Redis ping, outbox relay health,
market read-model reconciliation, market_ts_db (nếu bật), analytics_db (nếu bật).

---

## 11. Điều cần biết khi viết repository mới

1. **Inject `CORE_DB`, không inject repository token**:
   ```ts
   constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}
   ```
2. **Không được import `drizzle-orm` trong domain layer** — lint `no-domain-import-drizzle`
   + Biome `noRestrictedImports` sẽ fail.
3. **Port trả về plain record type** (`contracts.ts` hoặc `domain/entities/*.ts`),
   không trả về row của Drizzle — mapping entity ↔ record nằm ở infrastructure.
4. **Transaction**: dùng `resolveExecutor(this.db, ctx)` để hỗ trợ cả root handle
   lẫn transaction handle.
5. **Raw SQL**: dùng `sql` template với native binding, không nối chuỗi.
6. **Enum**: dùng value từ `src/db/schema/enums.ts`; domain enum riêng phải có
   `as const` map sang giá trị Postgres.
7. **Required field optional trong input type**: validate ở boundary trước khi gọi
   `.values(...)`, nếu không sẽ gặp lỗi type `TS2769`.
8. **Sau khi thêm bảng/cột**: chạy `npm run db:generate` + `npm run db:migrate`,
   rồi `npm run lint:all` + `npm run build` + `npx jest`.
