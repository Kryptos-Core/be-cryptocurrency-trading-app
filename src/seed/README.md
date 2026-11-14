# Seed dữ liệu

Script seed xóa dữ liệu liên quan user (và users) rồi **tạo lại users** từ file JSON. **Currencies** và **cặp thị trường (market pairs)** không phụ thuộc file seed tĩnh: backend **bootstrap từ Binance** khi khởi động nếu catalog trong DB đang rỗng.

## File seed

Dữ liệu user nằm trong **`src/seed/data/users.json`** (plaintext JSON, đã commit).
Password trong file là **plaintext** — script seed sẽ hash bằng bcrypt (12 rounds) trước
khi insert vào DB.

**Thứ tự resolve file:**

1. `SEED_USERS_JSON` env var (đường dẫn tuỳ chỉnh) — phải tồn tại, nếu không sẽ báo lỗi rõ ràng
2. `src/seed/data/users.json` (dữ liệu seed chính)
3. `src/seed/data/users.json.example` (fallback — template mẫu)

### Chỉnh sửa / thêm user

Sửa trực tiếp `src/seed/data/users.json`. Mỗi phần tử bắt buộc: `email`, `password`,
`role`; khuyến nghị `status` (`ACTIVE` | `BANNED` | `PENDING`). Không có gán `role` theo
email trong code. UUID user do seed sinh khi chạy.

Ví dụ một dòng:

```json
{
  "email": "admin@example.com",
  "password": "ChangeMeAdmin!",
  "first_name": "Admin",
  "last_name": "User",
  "status": "ACTIVE",
  "role": "ADMIN"
}
```

Template với các role phổ biến: [`data/users.json.example`](data/users.json.example).

### Lưu ý bảo mật

- File seed chứa **password plaintext** (hash khi seed) — **không dùng password thật**
  cho tài khoản production. File trong repo chỉ chứa tài khoản demo với password
  `ChangeMe*`.
- Nếu cần seed dữ liệu thật, hãy dùng `SEED_USERS_JSON` trỏ tới file ngoài repo
  (ví dụ trên VPS) thay vì commit vào git.
- `src/seed/data/users.json` **được commit** để fresh clone có thể seed ngay.

## Chạy seed

Từ thư mục `be-cryptocurrency-trading-app`:

```bash
# Development (đọc .env.development)
npm run db:seed:development

# Staging / Production (đọc .env.staging)
npm run db:seed:staging
```

Cần file **`.env.development`** hợp lệ (`CORE_DB_HOST`, `CORE_DB_PORT`, `CORE_DB_USERNAME`, `CORE_DB_PASSWORD`, `CORE_DB_NAME` (hoặc fallback `DB_*`)) — `npm run db:seed:development` đặt `NODE_ENV=development`.

> **Cảnh báo:** `db:seed` **TRUNCATE** các bảng `wallet_ledger`, `wallets`, `orders`,
> `trades`, `deposits`, `withdrawals`, `users`, `transaction_wallet` (RESTART IDENTITY CASCADE).

### Migration & reset

Schema được quản lý bằng **Drizzle ORM** (`drizzle-orm/node-postgres/migrator`),
không còn dùng TypeORM CLI:

```bash
# Áp dụng migration (đọc .env.development)
npm run db:migrate

# Áp dụng migration cho staging (đọc .env.staging, dùng bản build trong dist/)
npm run db:migrate:staging

# Reset toàn bộ: clean → migrate → seed
npm run db:reset
```

`npm run db:clean` dùng `pg` pool trực tiếp và **yêu cầu** biến môi trường
`ALLOW_DB_CLEAN` — thiếu biến này thì script dừng ngay (khi `NODE_ENV` là
`production` hoặc `staging`).

Script này **drop toàn bộ schema `public`** (CASCADE) rồi recreate — bao gồm cả
32 Postgres enum type. Bắt buộc phải drop type chứ không chỉ truncate, vì
`CREATE TYPE ... AS ENUM` trong baseline migration sẽ fail với
`type already exists` nếu enum type còn sót lại.

Khi sửa `src/db/schema/`, sinh migration mới bằng:

```bash
npm run db:generate   # sinh SQL + snapshot vào drizzle/
npm run db:studio     # mở Drizzle Studio để inspect schema
```

Chi tiết về schema mapping và quy ước raw SQL: [docs/DRIZZLE_MIGRATION.md](../../docs/DRIZZLE_MIGRATION.md).
Hướng dẫn deploy Docker local + generate/apply migration + seed đầy đủ:
[docs/DOCKER_LOCAL_DEV_DEPLOY.md](../../docs/DOCKER_LOCAL_DEV_DEPLOY.md).

## Sau khi seed

1. Khởi động backend (`npm run dev` cho dev; production: `npm run start:prod` sau `npm run build`).
2. Nếu bảng markets/currencies trống, ứng dụng sẽ tự sync từ Binance (theo `EXCHANGE_MODE`, testnet, v.v.).
3. **Fail-fast:** nếu sync Binance thất bại khi catalog đang rỗng, process có thể thoát sớm — kiểm tra log và biến môi trường Binance.

Đồng bộ thủ công (JWT + quyền admin): `POST /api/v1/exchange/sync-info`.

## Danh sách đăng nhập thử (sau seed mặc định)

Xem bảng trong [README.md](../../README.md) gốc backend.
