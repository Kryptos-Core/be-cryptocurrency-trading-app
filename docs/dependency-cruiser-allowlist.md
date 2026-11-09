# dependency-cruiser allowlist

Danh sách các vi phạm kiến trúc **đang được chấp nhận tạm thời** để
dependency-cruiser không chặn CI.

dependency-cruiser (v16) **không tự load file allowlist riêng** — exception
luôn được nhúng inline trong [`.dependency-cruiser.cjs`](../.dependency-cruiser.cjs)
dưới dạng `pathNot:` trong `from`/`to`, hoặc `options.doNotFollow`.

File này là **tài liệu track** cho các exception đó, không phải config.

## Cách thêm exception mới

1. Mở [`.dependency-cruiser.cjs`](../.dependency-cruiser.cjs).
2. Tìm rule cần nới lỏng.
3. Thêm `pathNot: '<regex>'` vào clause `from` (hoặc `to`) — hoặc tạo biến
   thể mới với `severity: 'warn'`.
4. Thêm comment block ngay trên rule đó, ghi expiry date + ticket reference:

```js
{
  name: 'no-domain-import-nestjs-decorators',
  severity: 'error',
  comment:
    'Domain layer MUST NOT depend on NestJS framework. ' +
    'Legacy matching services excluded pending refactor (PROJ-1234).',
  from: {
    path: '^src/modules/[^/]+/domain/',
    pathNot: '^src/modules/matching/domain/services/.*\\.ts$', // legacy, expires 2026-12-31
  },
  to: { path: '@nestjs/(common|core|platform-.*|typeorm|config|cqrs|event-emitter|websockets|bull|schedule|jwt|passport|swagger|terminus|throttler|microservices|testing)' },
},
```

5. Thêm một dòng vào bảng tracking bên dưới.

## Điểm khởi động từ cấu hình hiện tại

`.dependency-cruiser.cjs` hiện chỉ có **một** `pathNot` đang hoạt động:

| Rule | `pathNot` | Ý nghĩa |
|---|---|---|
| `no-common-import-modules` | `^src/common/(bull-board\|outbox)/` | Cho phép `src/common/bull-board` và `src/common/outbox` import từ `src/modules/` |

Mọi entry còn lại trong bảng dưới **chưa được nhúng** vào config — chúng là
nợ kỹ thuật đã biết, cần thêm `pathNot` khi sẵn sàng nới lỏng rule.

## Tracking table

| Path | Rule | Reason | Expiry | Ticket |
|---|---|---|---|---|
| `src/modules/matching/domain/services/*.ts` | `no-domain-import-nestjs-decorators` | legacy pending refactor | 2026-12-31 | PROJ-1234 |
| `src/modules/blockchain/domain/services/deposit-fx.service.ts` | `no-domain-import-nestjs-decorators` | legacy pending refactor | 2026-12-31 | PROJ-1235 |
| `src/common/bull-board/*` | `no-common-import-modules` | tightly coupled to bull queues | 2026-12-31 | PROJ-1236 |
| `src/common/outbox/*` | `no-common-import-modules` | uses outbox wiring from modules | 2026-12-31 | PROJ-1237 |
| `src/common/reconciliation/*` | `no-common-import-modules` | reconciliation cron reads blockchain module | 2026-12-31 | PROJ-1238 |
| `src/modules/orders/application/use-cases/create-order.use-case.ts` | `no-typeorm-entity-import-in-application-or-controllers` | still returns ORM entity; refactor planned | 2026-12-31 | PROJ-1239 |
| `src/modules/markets/application/queries/get-market-pair.query.ts` | `no-typeorm-entity-import-in-application-or-controllers` | read-model uses ORM entity directly | 2026-12-31 | PROJ-1240 |

## Review checklist (quarterly)

- [ ] Walk through từng entry; xác nhận ticket vẫn còn active.
- [ ] Extend hoặc xoá entry đã hết hạn.
- [ ] Nếu một path đã được refactor → xoá entry tương ứng trong
      `.dependency-cruiser.cjs` (và cả dòng trong bảng này).
- [ ] Cập nhật bảng "Điểm khởi động từ cấu hình hiện tại" nếu `pathNot` đã thay đổi.
