# Hướng dẫn Seed Users vào Production Database (VPS)

> **Last reviewed: 2026-11-08** — verified against `src/seed/`, `src/migrations/*Seed*.ts`. Seed data là **plaintext JSON** (không còn mã hoá); password được hash bcrypt lúc seed.

> **Phạm vi:** Seed dữ liệu người dùng từ file `users.json` vào database PostgreSQL production trên VPS.
>
> **Bảo mật:** File seed chứa **password plaintext**. File trong repo chỉ chứa tài khoản demo (`ChangeMe*`). Khi seed tài khoản thật, dùng `SEED_USERS_JSON` trỏ tới file ngoài repo (nằm trên VPS) và **không** commit file đó.

---

## Tổng quan kiến trúc

```
Developer Machine                          VPS Production
─────────────────                         ───────────────
users.json.example                         ┌─────────────────────────────────────┐
      │                                   │          Docker Stack               │
      ▼                                   │                                     │
users.json (ngoài repo)                   │  NestJS (dist/)                    │
      │                                   │  PostgreSQL (CORE_DB_*)             │
      │  scp (kênh an toàn)                │  Redis                             │
      ▼                                   │  Kafka                             │
/opt/kryptos-core/seeds/users.json        │  ...                               │
      │                                   └─────────────────────────────────────┘
      │  SEED_USERS_JSON trỏ tới file này
      ▼
  db:seed:staging
      │
      ▼
 PostgreSQL production ← users seeded (password_hash via bcrypt)
```

---

## Quy ước tên biến trong guide

| Biến | Ý nghĩa |
|------|---------|
| `<PROJECT_ROOT>` | Thư mục gốc project: `be-cryptocurrency-trading-app` |
| `<SEED_KEY>` | Giá trị `` (64 hex chars) |
| `<VPS_USER>` | User SSH trên VPS (ví dụ: `deploy`, `root`) |
| `<VPS_HOST>` | IP hoặc domain của VPS |
| `<DB_PASSWORD>` | Password của PostgreSQL user `kryptos_user` |

---

## Bước 0 — Chuẩn bị local (Developer Machine)

### 0.1. Clone repo (nếu chưa có)

```bash
git clone https://github.com/your-org/be-cryptocurrency-trading-app.git
cd be-cryptocurrency-trading-app
```

### 0.2. Cài đặt phụ thuộc

```bash
npm install
```

### 0.3. Copy file môi trường

```bash
# Repo chưa có file .env.prod.example — copy từ template gần nhất rồi điền giá trị:
cp .env.staging.example .env.prod
# Hoặc copy từ VPS nếu có sẵn:
# scp <VPS_USER>@<VPS_HOST>:/opt/kryptos-core/.env.prod .env.prod
```

### 0.4. Build production

```bash
npm run build
```

Sau bước này, output sẽ nằm ở thư mục `dist/`.

---

## Bước 1 — Chỉnh sửa danh sách users

### 1.1. Copy file mẫu

```bash
cp src/seed/data/users.json.example src/seed/data/users.json
```

### 1.2. Mở và chỉnh sửa

```bash
# Mở bằng editor bất kỳ
code src/seed/data/users.json
# hoặc
nano src/seed/data/users.json
```

### 1.3. Cấu trúc mỗi user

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

| Trường | Bắt buộc | Mô tả | Giá trị hợp lệ |
|--------|:--------:|-------|-----------------|
| `email` | ✅ | Email đăng nhập (sẽ lowercase tự động) | string, unique |
| `password` | ✅ | Mật khẩu plaintext (sẽ hash bằng bcrypt) | string |
| `first_name` | ❌ | Tên | string |
| `last_name` | ❌ | Họ | string |
| `status` | ❌ | Trạng thái (mặc định: `ACTIVE`) | `ACTIVE`, `BANNED`, `PENDING` |
| `role` | ✅ | Vai trò | `TRADER`, `ADMIN`, `RISK_OFFICER`, `SUPPORT_AGENT`, `MARKET_MAKER`, `FINANCE_MANAGER` |

### 1.4. Ví dụ đầy đủ

```json
[
  {
    "email": "admin@yourdomain.com",
    "password": "SuperSecretAdmin!2026",
    "first_name": "System",
    "last_name": "Administrator",
    "status": "ACTIVE",
    "role": "ADMIN"
  },
  {
    "email": "risk@yourdomain.com",
    "password": "RiskOfficer!2026",
    "first_name": "Risk",
    "last_name": "Officer",
    "status": "ACTIVE",
    "role": "RISK_OFFICER"
  },
  {
    "email": "trader1@yourdomain.com",
    "password": "TraderOne!2026",
    "first_name": "Alice",
    "last_name": "Trader",
    "status": "ACTIVE",
    "role": "TRADER"
  },
  {
    "email": "support@yourdomain.com",
    "password": "SupportAgent!2026",
    "first_name": "Support",
    "last_name": "Agent",
    "status": "ACTIVE",
    "role": "SUPPORT_AGENT"
  }
]
```

### 1.5. Validation

Script seed sẽ tự động validate các rule sau khi chạy. Nếu có lỗi, script sẽ dừng và thông báo.

---

## Bước 2 — Chuẩn bị file seed (plaintext, ngoài repo)

> Seed data **không còn được mã hoá**. File chứa password plaintext nên phải nằm
> **ngoài repo** và được truyền sang VPS qua kênh an toàn.

### 2.1. Tạo file seed local (KHÔNG trong repo)

```bash
mkdir -p ~/kryptos-seeds
cp src/seed/data/users.json.example ~/kryptos-seeds/users.json
nano ~/kryptos-seeds/users.json   # điền email + password thật
```

File trong repo (`src/seed/data/users.json`) **chỉ chứa tài khoản demo** (`ChangeMe*`)
và được commit để fresh clone có thể seed ngay.

### 2.2. Xác nhận file hợp lệ

```bash
node -e "const u=require('/path/to/users.json'); console.log(u.length, 'users')"
```

### 2.3. Bảo mật

```
QUAN TRỌNG:
- File seed chứa password PLAINTEXT — KHÔNG commit vào git
- KHÔNG gửi file qua chat/email không mã hoá
- Xoá file local sau khi seed xong (xem Bước 6)
```

**Khuyến nghị:** Dùng 1Password, HashiCorp Vault, hoặc AWS Secrets Manager để lưu file.

---

## Bước 3 — Copy file seed lên VPS

### 3.1. Copy `users.json` lên VPS

```bash
# Qua scp (secure copy)
scp ~/kryptos-seeds/users.json <VPS_USER>@<VPS_HOST>:/tmp/users.json
```

### 3.2. Trỏ `SEED_USERS_JSON` tới file trên VPS

SSH vào VPS, thêm vào `.env.prod` (hoặc `.env.staging`):

```bash
ssh <VPS_USER>@<VPS_HOST>
# Trên VPS:
nano /opt/kryptos-core/.env.prod
# Thêm dòng:
# SEED_USERS_JSON=/opt/kryptos-core/seeds/users.json
```

**Cách 2 — Dùng `sops` (nếu đã cấu hình)**

```bash
# Encrypt .env.prod với sops trước khi gửi
sops -e .env.prod > .env.prod.enc
scp .env.prod.enc <VPS_USER>@<VPS_HOST>:/tmp/
# Trên VPS:
sops -d /tmp/.env.prod.enc > /opt/kryptos-core/.env.prod
```

### 3.3. Di chuyển file seed vào đúng vị trí

```bash
ssh <VPS_USER>@<VPS_HOST>
sudo mkdir -p /opt/kryptos-core/seeds
sudo mv /tmp/users.json /opt/kryptos-core/seeds/users.json
sudo chown deploy:deploy /opt/kryptos-core/seeds/users.json
chmod 600 /opt/kryptos-core/seeds/users.json
```

---

## Bước 4 — Chạy seed trên Production

### 4.1. Cách A — Chạy trực tiếp trong container (Khuyến nghị)

```bash
ssh <VPS_USER>@<VPS_HOST>
cd /opt/kryptos-core

# Chạy seed script trong container
docker exec -it kryptos-core-app-1 node -r tsconfig-paths/register dist/seed/run-seed.js
```

> **Lưu ý:** Container phải được build với seed scripts trong `dist/`. Đảm bảo `docker/Dockerfile` đã copy `src/seed/` vào image.

### 4.2. Cách B — Chạy từ source trên VPS

```bash
ssh <VPS_USER>@<VPS_HOST>
cd /opt/kryptos-core

# Pull code mới nhất
git pull origin main

# Build
npm run build

# Chạy seed với production env
NODE_ENV=production npm run db:seed:staging
```

### 4.3. Cách C — Dùng Docker Compose override (nếu có)

```bash
# Tạo override file tạm thời để chạy seed
ssh <VPS_USER>@<VPS_HOST>
cd /opt/kryptos-core

# Chạy seed bằng docker-compose exec
docker compose exec -T app node -r tsconfig-paths/register dist/seed/run-seed.js
```

### 4.4. Kiểm tra kết nối database trước khi seed

```bash
# Kiểm tra container đang chạy
docker ps | grep crypto

# Kiểm tra logs
docker logs kryptos-core-app-1 --tail 20

# Kiểm tra kết nối DB từ container
docker exec -it kryptos-core-app-1 sh -c "pg_isready -h postgres -U kryptos_user -d kryptos_core_platform"
```

### 4.5. Chạy seed thực tế

```bash
# Đảm bảo env vars đúng
export NODE_ENV=production
export SEED_USERS_JSON=/opt/kryptos-core/seeds/users.json

# Chạy seed
npm run db:seed:staging
```

### 4.6. Output mong đợi

```
🗑️  Clearing user-related data (wallet_ledger, wallets, orders, trades, deposits, withdrawals, users, plus optional legacy tables)...
✅ Cleared.
📄 Seed users file: /opt/kryptos-core/seeds/users.json
📥 Seeding 4 users...
✅ Users seeded.

🎉 Seed done. Users imported.
   Currencies & market pairs will sync automatically from Binance on backend startup if catalog is empty.
   Login e.g. admin@yourdomain.com / (password from your seed file)
```

---

## Bước 5 — Xác minh kết quả

### 5.1. Kiểm tra users đã được tạo

```bash
# Truy cập PostgreSQL trong container
docker exec -it kryptos-core-db-1 psql -U kryptos_user -d kryptos_core_platform

# Chạy query
SELECT user_id, email, first_name, last_name, status, role, created_at FROM users;
```

### 5.2. Xác minh password hash

```bash
# Kiểm tra password_hash đã được tạo (không phải plaintext)
SELECT email, password_hash, length(password_hash) AS hash_length FROM users;
```

Output mong đợi:

```
             email              |                              password_hash                               | hash_length
-------------------------------+------------------------------------------------------------------------+-------------
 admin@yourdomain.com          | $2a$12$............                                                            |          60
 risk@yourdomain.com           | $2a$12$............                                                            |          60
 trader1@yourdomain.com        | $2a$12$............                                                            |          60
 support@yourdomain.com        | $2a$12$............                                                            |          60
(4 rows)
```

- Password hash bcrypt có độ dài **60 ký tự**, bắt đầu bằng `$2a$12$` (salt rounds = 12)
- **KHÔNG BAO GIỜ** có plaintext password trong database

### 5.3. Xác minh email unique

```bash
SELECT email, COUNT(*) FROM users GROUP BY email HAVING COUNT(*) > 1;
```

Kết quả mong đợi: **không có dòng nào** (0 rows).

### 5.4. Login thử

```bash
curl -X POST https://api-kryptos-core.maxnoah.io.vn/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@yourdomain.com","password":"SuperSecretAdmin!2026"}'
```

Output mong đợi:

```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "expires_in": 86400,
  "user": {
    "user_id": "...",
    "email": "admin@yourdomain.com",
    "role": "ADMIN"
  }
}
```

---

## Bước 6 — Dọn dẹp và bảo mật

### 6.1. Xoá plaintext seed file trên VPS

```bash
# Xác nhận không có users.json plaintext trên VPS
ls -la /opt/kryptos-core/src/seed/data/

# Nếu có users.json (plaintext), xoá ngay
sudo rm /opt/kryptos-core/src/seed/data/users.json
```

### 6.2. Xoá file tạm thời

```bash
# Xoá các file tạm nếu có
rm -f /tmp/users.json
rm -f /tmp/.env.prod.seeded
```

### 6.3. Xoá file seed chứa password thật trên VPS (nếu không cần re-seed)

```bash
sudo rm -f /opt/kryptos-core/seeds/users.json
```

> **Lưu ý:** File `src/seed/data/users.json` trong repo chỉ chứa tài khoản demo —
> được commit bình thường. File seed chứa tài khoản thật phải nằm **ngoài repo**
> (ví dụ `/opt/kryptos-core/seeds/users.json`) và không bao giờ được commit.

---

## Troubleshooting

### Lỗi: `SEED_USERS_JSON points to "..." which does not exist`

```bash
# Kiểm tra file tồn tại
ls -la /opt/kryptos-core/seeds/

# Copy lại nếu thiếu
scp ~/kryptos-seeds/users.json <VPS_USER>@<VPS_HOST>:/opt/kryptos-core/seeds/
```

### Lỗi: `No seed users file found`

```bash
# Copy users.json.example từ repo
cp src/seed/data/users.json.example src/seed/data/users.json
```

### Lỗi: `ECONNREFUSED` kết nối PostgreSQL

```bash
# Kiểm tra PostgreSQL container đang chạy
docker ps | grep postgres

# Kiểm tra log
docker logs kryptos-core-db-1 --tail 30

# Restart nếu cần
docker compose restart postgres
```

### Lỗi: `Seed users[0] missing string "email"`

```bash
# Kiểm tra file JSON hợp lệ
node -e "JSON.parse(require('fs').readFileSync('/opt/kryptos-core/seeds/users.json','utf8'))"
```

### Lỗi: `Seed users[0] unknown "role" XXX`

Kiểm tra `role` trong file JSON phải là một trong các giá trị:
- `TRADER`
- `ADMIN`
- `RISK_OFFICER`
- `SUPPORT_AGENT`
- `MARKET_MAKER`
- `FINANCE_MANAGER`

### Lỗi: Duplicate key constraint (email đã tồn tại)

Script seed tự động TRUNCATE bảng `users` trước khi insert. Nếu vẫn lỗi, kiểm tra:

```bash
# Kiểm tra email trùng lặp trong DB
docker exec -it kryptos-core-db-1 psql -U kryptos_user -d kryptos_core_platform \
  -c "SELECT email FROM users GROUP BY email HAVING COUNT(*) > 1;"
```

### Lỗi: Container không có seed scripts

```bash
# Build lại image với seed scripts (staging compose)
docker compose --env-file docker/.env.fresh.staging \
  -f docker/docker-compose.app.yml up -d --build app
```

---

## Appendix — Một số câu lệnh hữu ích

### Xem users đã seed

```bash
docker exec -it kryptos-core-db-1 psql -U kryptos_user -d kryptos_core_platform \
  -c "SELECT email, role, status, created_at FROM users ORDER BY created_at;"
```

### Đếm số users

```bash
docker exec -it kryptos-core-db-1 psql -U kryptos_user -d kryptos_core_platform \
  -c "SELECT role, COUNT(*) FROM users GROUP BY role;"
```

### Xem seed log gần nhất

```bash
docker logs kryptos-core-app-1 --since 5m | grep -E "(seed|Successfully|Cleared)"
```

### Reset hoàn toàn và seed lại

```bash
# ⚠️ CẢNH BÁO: Xoá toàn bộ dữ liệu liên quan đến users
# CHỈ chạy trong môi trường development hoặc khi thật sự cần reset

NODE_ENV=production npm run db:seed:staging
```

### Xem nội dung file seed (debugging)

```bash
cat /opt/kryptos-core/seeds/users.json
```

---

## Security Checklist

- [ ] File seed chứa tài khoản thật đã được copy lên VPS (`/opt/kryptos-core/seeds/users.json`, mode 600)
- [ ] `SEED_USERS_JSON` đã được set trong `.env.prod` trên VPS (không phải trong code)
- [ ] File seed chứa tài khoản thật **KHÔNG** nằm trong repo / git history
- [ ] Password trong file seed là mạnh (ít nhất 12 ký tự, có uppercase + lowercase + number + special)
- [ ] Không có user nào có role `ADMIN` với password yếu
- [ ] Sau khi seed thành công, đổi password của tất cả users (đặc biệt là ADMIN) ngay lập tức qua API hoặc trực tiếp trong DB
- [ ] File seed đã được backup cùng với `.env.prod` trong secret management system
