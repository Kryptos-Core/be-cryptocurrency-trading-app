# Quyết định tầng Data Access (Repository + Drizzle + Raw SQL)

> Last reviewed: 2026-11-11 — verified against `src/db/transaction-context.ts`,
> `src/modules/**/infrastructure/persistence/`, `src/modules/**/repositories/`.
>
> **Đã thay đổi:** TypeORM đã được thay bằng **Drizzle ORM**. `BaseRepository`,
> `EntityManager`, `DataSource` và adapter placeholder `?` đều không còn tồn tại.

Tài liệu này mô tả **khi nào** dùng Drizzle query builder, **raw SQL** qua `sql` template,
hay **Service inject `CORE_DB` trực tiếp**. Mục tiêu: tách **business orchestration**
(Service) khỏi **persistence** (Repository), đồng thời giữ **KISS** — không ép một pattern
cho mọi file.

**Xem thêm:** [DRIZZLE_MIGRATION.md](./DRIZZLE_MIGRATION.md) · [BASE_REPOSITORY_USAGE.md](./BASE_REPOSITORY_USAGE.md)

---

## Bảng quyết định nhanh

| Lựa chọn | Khi nào dùng | Ví dụ trong codebase |
|----------|----------------|------------------------|
| **Drizzle query builder** | CRUD đơn giản trên **một bảng**, có type-safe filter/select | `NotificationRepository`, `CurrencyRepository`, `MarketMakerConfigRepository` |
| **Drizzle query builder + join** | Đọc admin nhiều bảng, cần `with` / `leftJoin` | `OrderRepositoryImpl.findAllForAdmin` |
| **Raw SQL qua `sql` template** | `FOR UPDATE`, `SKIP LOCKED`, `RETURNING`, `GROUP BY` phức tạp, reconciliation | `WalletRepositoryImpl`, `MatchingRepository`, `OutboxRelayService` |
| **Service + `CORE_DB` trực tiếp** | Chỉ nên là **tạm thời** hoặc **legacy**; chuẩn dài hạn là đưa xuống repository | Ưu tiên refactor về repository |

---

## TransactionContext — Opaque Interface

Domain **không bao giờ import ORM**. Dùng `TransactionContext` (opaque token):

```typescript
// src/common/types/transaction-context.ts
export type TransactionContext = object;
```

Domain port nhận `TransactionContext`; infrastructure ép về **handle transaction thật của Drizzle**:

```typescript
// src/db/transaction-context.ts
export function getTransaction(ctx: TransactionContext): DbTransaction {
  return ctx as unknown as DbTransaction;
}

export function resolveExecutor(db: NodePgDatabase<typeof schema>, ctx?: TransactionContext): DbExecutor {
  return ctx ? getTransaction(ctx) : db;
}
```

---

## Ma trận hybrid: SP | Drizzle builder | Raw SQL

Chọn **một** lớp chính cho mỗi thao tác; khi cần hai lớp phải có **lý do trong PR** hoặc **ADR** —
xem [ARCHITECTURE.md](./ARCHITECTURE.md).

| Loại thao tác | Stored procedure | Drizzle builder | Raw SQL (`sql`) |
|---------------|------------------|-----------------|-----------------|
| **Ghi nghiệp vụ nhiều bước / invariant** | Ưu tiên | Tránh (trừ transaction đơn giản một bảng) | Hiếm |
| **Đọc theo khóa / một dòng** | Tùy module | Thường dùng | Migration / seed |
| **Danh sách admin, filter động** | Có thể (SP tham số) | Thường dùng | Khi plan đã tối ưu |
| **Locking / concurrency** | — | Hiếm | Luôn (`FOR UPDATE`, `SKIP LOCKED`) |
| **Migration / seed / DDL** | Không | Không | Luôn |

### Default theo module (tham chiếu nhanh)

| Module / bounded context | Ghi chú ngắn |
|--------------------------|--------------|
| **Orders / Matching** | Raw SQL cho khớp lệnh / sổ lệnh; query builder cho admin listing |
| **Users / Auth** | Raw SQL đã được verify; Auth dùng **Clean Architecture** (`domain/ports/`, `application/use-cases/`) |
| **Markets / Currencies / Wallets** | Hybrid: builder cho CRUD, raw SQL cho balance mutation có `FOR UPDATE` |
| **Treasury main wallet** | Repository riêng; service không tự query |
| **Managed wallets (deposit UI)** | `ManagedWalletsDataRepository` + `TreasuryTransactionWalletRepository` |
| **Treasury operations / transaction wallets** | Repository + transaction nội bộ |

---

## Transaction: đặt ở đâu?

| Vị trí | Khi nào |
|--------|---------|
| **Repository** (ưu tiên) | Một aggregate / một nhóm bảng cố định trong module; ví dụ `clearDefaultAndSetMainWallet`, `setDefaultUserDepositInTransaction`. |
| **Service** (exception) | Orchestration **xuyên** nhiều repository không muốn gom transaction chung vào một "god repository"; phải **ghi rõ trong PR**. |

---

## Database Query Pattern

- **Repository** (hoặc lớp data access tương đương) ưu tiên Drizzle builder / raw SQL PostgreSQL-native.
- **Service** không ghép chuỗi SQL động cho logic nghiệp vụ; tham số luôn bind qua native binding.
- **Không còn placeholder `?`** — adapter `src/common/database/pg-placeholder-adapter.ts` đã bị xoá.
  Drizzle `sql` template sinh sẵn `$1`, `$2`… nên không cần monkey-patch.

---

## Transaction

- Ưu tiên bọc `this.db.transaction(...)` **trong repository**, expose một method nghiệp vụ
  (ví dụ `finalizeOperationWithOnchainRow`).
- **Service** gọi một method có tên rõ ý nghĩa domain, không lộ transaction handle ra controller.
- Policy kiểm tra: `scripts/check-uow-policy.mjs` + allowlist `scripts/uow-policy-allowlist.txt`.

---

## Drizzle schema và Repository pattern

- **Schema** = khai báo bảng bằng `pgTable` trong `src/db/schema/<context>.ts` — nguồn sự thật duy nhất.
- **Repository** = nơi tập trung truy vấn cho module đó, implement domain port.
- Tránh **Active Record kiểu** — mọi thứ truy vấn trực tiếp trong Service làm khó unit test và trùng lặp query.

---

## Kiểm chứng contract query/integration

- Spec ví dụ: `src/modules/matching/matching.ioc-fok.integration.spec.ts` — khi bật
  (`RUN_APP_BOOT_INTEGRATION=true`) full app bootstrap sẽ kiểm tra contract NestJS ↔ PostgreSQL/infrastructure thực tế.

---

## Unit of Work + transactional outbox (ghi nhất quán)

Luồng ghi (**markets**, **on-chain deposits**, …) có thể dùng **cùng một transaction** cho:
entity nghiệp vụ + append **`integration_outbox`**.

- **`UnitOfWork.run(callback)`** — trả về transaction handle cho callback; domain dùng `TransactionContext`,
  infrastructure map sang handle của Drizzle.
- **Repository**: method `*WithinTransaction(..., ctx)` khi cần cùng connection đang mở transaction.
- **OutboxAppender**: `append(ctx, input)` ghi vào `integration_outbox` bằng chính transaction handle đó.
- **Relay**: Bull gọi `OutboxRelayService.flushOnce` → **`OutboxIntegrationSyncService.dispatchRow`**
  cập nhật `read_*` + notification (đồng bộ, per-row transaction).

Chi tiết + flag env: [ARCHITECTURE.md](./ARCHITECTURE.md).

## Đọc từ read model (CQRS read side)

- **`read_market_pairs`** — flag `READ_MARKETS_FROM_PROJECTION`; `GetMarketPairQuery` chỉ dùng projection khi filter đơn giản.
- **`read_onchain_deposits`** — flag `READ_MODEL_ONCHAIN_DEPOSITS`; listing deposit merge với nguồn ghi cho các loại không phải deposit.

## Liên kết

- [DRIZZLE_MIGRATION.md](./DRIZZLE_MIGRATION.md) — mapping table, quy ước kiểu dữ liệu, raw SQL.
- [BASE_REPOSITORY_USAGE.md](./BASE_REPOSITORY_USAGE.md) — mẫu repository hiện tại.
- [REDIS_USAGE.md](./REDIS_USAGE.md) — cache / lock (không thay thế repository, bổ sung cho performance).
- [ARCHITECTURE.md](./ARCHITECTURE.md) — outbox relay, bus, read model, ranh giới module.
- [ARCHITECTURE_FULL_ROLLOUT.md](./ARCHITECTURE_FULL_ROLLOUT.md) — relay + on-chain read model.
