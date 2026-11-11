# Mẫu Repository - Cách sử dụng hiện tại

> Last reviewed: 2026-11-11 — verified against `src/db/transaction-context.ts` và
> `src/modules/*/infrastructure/persistence/*.repository.impl.ts`.
>
> **Đã thay đổi:** BaseRepository dùng chung (`src/common/repositories/base.repository.ts`)
> đã bị xoá trong quá trình chuyển sang Drizzle ORM. Mỗi repository hiện implement trực tiếp
> domain port của context với Drizzle query builder hoặc raw SQL qua `sql` template.

## Tổng quan

Repository trong dự án hiện:

1. **Implement domain port** (`domain/ports/*-repository.port.ts`) — không phải extend base class.
2. **Inject `CORE_DB`** thay vì `@InjectRepository(Entity)` / `DataSource`.
3. **Trả về plain record type** (`contracts.ts` hoặc `domain/entities/*.ts`), không trả về row
   của ORM — mapping entity ↔ record nằm ở tầng infrastructure.
4. **Hỗ trợ transaction** qua `TransactionContext` opaque + `resolveExecutor()`.

Chi tiết mapping table và quy ước raw SQL: [DRIZZLE_MIGRATION.md](./DRIZZLE_MIGRATION.md).

## Cấu trúc

```typescript
import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { resolveExecutor } from '@/db/transaction-context';
import { currencies } from '@/db/schema/currencies';
import type { CurrencyRecord } from '../contracts';
import type { CurrencyRepositoryPort } from '../domain/ports/currency-repository.port';

@Injectable()
export class CurrencyRepository implements CurrencyRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async findById(id: string, ctx?: TransactionContext): Promise<CurrencyRecord | null> {
    const executor = resolveExecutor(this.db, ctx);
    const [row] = await executor.select().from(currencies).where(eq(currencies.currencyId, id)).limit(1);
    return row ?? null;
  }
}
```

## Các mẫu truy vấn thường dùng

| Nhu cầu | Cách làm |
|---|---|
| Insert 1 row | `executor.insert(table).values({...})` |
| Insert nhiều row | `executor.insert(table).values([...])` |
| Upsert | `executor.insert(table).values({...}).onConflictDoUpdate({ target, set })` |
| Insert bỏ qua trùng | `.onConflictDoNothing()` |
| Select có điều kiện | `executor.select().from(table).where(eq(table.col, val))` |
| Tìm kiếm chuỗi | `ilike(table.name, \`%${term}%\`)` kết hợp `or(...)` |
| Phân trang | `.limit(limit).offset((page - 1) * limit)` + `count()` riêng |
| Join | `executor.select({ order: orders, pair: marketPairs }).from(orders).leftJoin(marketPairs, eq(...))` |
| Xoá | `executor.delete(table).where(eq(table.col, val))` |
| Raw SQL phức tạp | `executor.execute(sql\`...\`)` — xem [DRIZZLE_MIGRATION.md §6](./DRIZZLE_MIGRATION.md#6-quyết-định-giữ-raw-sql-ở-đâu-và-tại-sao) |

## Transaction

```typescript
// Trong infrastructure layer — transaction handle được truyền qua TransactionContext
const executor = resolveExecutor(this.db, ctx);
```

Chỉ infrastructure layer được gọi trực tiếp `this.db.transaction(...)`; application và
domain layer phải đi qua `UnitOfWork`. Policy được kiểm bởi
`scripts/check-uow-policy.mjs` (allowlist: `scripts/uow-policy-allowlist.txt`).

## Lưu ý

- **Required field optional trong input type**: validate ở boundary trước khi gọi `.values(...)`,
  nếu không sẽ gặp lỗi type `TS2769`.
- **Enum**: dùng value từ `src/db/schema/enums.ts`; domain enum riêng phải map sang giá trị Postgres.
- **Raw SQL**: luôn dùng native binding `sql\`... ${value} ...\``, không nối chuỗi.
- **Soft delete**: implement riêng trong repository cụ thể (không có base class để kế thừa).
