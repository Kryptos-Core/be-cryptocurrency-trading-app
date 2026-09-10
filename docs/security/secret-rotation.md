# Quy trình Rotate Secret — Kryptos Core

> Mỗi secret bên dưới có chu kỳ rotate và quy trình cụ thể. Khi có sự cố (leak), rotate NGAY không đợi cuối chu kỳ.

---

## Chu kỳ rotate mặc định

| Secret class | Chu kỳ rotate | Lý do |
|---|---|---|
| **CRITICAL** (wallet keys, JWT, GCP SA, DB) | 90 ngày hoặc NGAY khi có sự cố | Rủi ro tài chính + toàn quyền hệ thống |
| **HIGH** (payment processor, CDN, SMTP, encryption keys) | 180 ngày hoặc NGAY khi có sự cố | Rủi ro tài chính + data exposure |
| **MEDIUM** (testnet keys, internal CAS) | 365 ngày hoặc NGAY khi có sự cố | Tác động hạn chế |
| **LOW** (non-secret API like public endpoint) | Không cần rotate | — |

---

## Generate secret mới

### Trên macOS / Linux
```bash
bash scripts/generate-secrets.sh > /tmp/new-secrets.txt
# Sau đó copy từng giá trị vào .env.production trên VPS
```

### Trên Windows
```powershell
pwsh scripts/generate-secrets.ps1
# Sau đó copy từng giá trị vào .env.production trên VPS
```

### Trực tiếp (chỉ generate 1 key)
```bash
# 32-byte base64 (general password)
openssl rand -base64 32

# 32-byte hex (AES-256 key — phải đúng 64 hex chars)
openssl rand -hex 32

# 64-byte base64 (JWT secret — extra entropy)
openssl rand -base64 64
```

---

## Quy trình rotate theo từng secret

### 1. GCP Firebase Admin SDK Service Account

**Khi nào rotate:**
- Ngay khi có leak
- Mỗi lần có thay đổi quyền của SA
- Khi người có quyền truy cập rời team

**Cách rotate:**
1. Cloud Console → IAM & Admin → Service Accounts
2. Chọn `firebase-adminsdk-fbsvc@kryptos-core-418c7.iam.gserviceaccount.com`
3. Tab **Keys** → **Add Key** → **Create new key** → JSON
4. **Không xóa key cũ ngay** — đợi deploy xong mới xóa
5. Lưu file JSON mới ra ngoài repo, ví dụ `~/.secrets/kryptos-core/firebase-new.json`
6. Cập nhật `FIREBASE_SERVICE_ACCOUNT_PATH` trên VPS → file mới
7. Restart service, smoke-test Firebase admin auth
8. Quay lại Cloud Console → **xóa key cũ**

**Verify:**
```bash
# Trên VPS
node -e "const a = require('./firebase-service-account.json'); console.log(a.private_key_id)"
# Phải in ra key_id mới
```

### 2. ETH / TRON Hot Wallet Private Keys

**⚠️ QUAN TRỌNG: Nếu key bị leak, ATTACKER CÓ THỂ ĐANG DRAIN TIỀN. SWEEP TRƯỚC KHI ROTATE.**

**Cách rotate:**
1. Mở MetaMask / TronLink cho ví hiện tại
2. **Sweep ALL balance** → ví mới (generate private key mới trong ví khác)
3. Sau khi sweep xong, generate private key mới cho hot wallet
4. Cập nhật `ETH_HOT_WALLET_PRIVATE_KEY` / `TRON_HOT_WALLET_PRIVATE_KEY` trên VPS
5. Restart service
6. Kiểm tra logs từ thời điểm leak đến giờ — phát hiện unauthorized sweep

**Trên testnet:**
- Sepolia faucet: <https://sepoliafaucet.com/>
- TRON Nile faucet: <https://nileex.io/join/getJoinPage>

### 3. JWT Secret

**⚠️ Rotate JWT_SECRET sẽ LOGOUT tất cả user. Communicate trước ít nhất 24h.**

**Cách rotate (dual-key transition window — an toàn nhất):**

```typescript
// src/auth/jwt.module.ts
const oldSecret = process.env.JWT_SECRET_OLD;
const newSecret = process.env.JWT_SECRET_NEW;

@Module({
  providers: [
    {
      provide: 'JWT_SECRETS',
      useValue: { old: oldSecret, new: newSecret },
    },
    JwtStrategy,
  ],
})
export class AuthModule {}

// Strategy
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(@Inject('JWT_SECRETS') private secrets: { old: string; new: string }) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: [secrets.old, secrets.new],  // Try new first, fallback to old
    });
  }
}
```

**Sau khi deploy:**
- Users vẫn login được bằng token cũ (verify với old secret)
- User mới login → ký với new secret
- Sau 7 ngày (khi hết hạn token cũ): remove `JWT_SECRET_OLD` from config

### 4. Postgres / Redis Passwords

**Postgres:**
```sql
-- Trên prod DB
ALTER USER kryptos_user WITH PASSWORD '<new-password-from-secrets-bundle>';

-- Update .env on VPS
-- CORE_DB_PASSWORD=<new-value>

-- Restart service
-- Test connection
psql -h 127.0.0.1 -U kryptos_user -d kryptos_core_platform -c "SELECT 1;"
```

**Redis:**
```bash
# Trên prod Redis server
redis-cli CONFIG SET requirepass "<new-password>"
# Persist to redis.conf
redis-cli CONFIG REWRITE

# Update .env on VPS
# REDIS_PASSWORD=<new-value>

# Test
redis-cli -a "<new-password>" PING
```

### 5. WALLET_ENCRYPTION_KEY + SEED_DATA_ENCRYPTION_KEY + BINANCE_CREDENTIALS_ENCRYPTION_KEY

**⚠️ Rotate encryption keys yêu cầu RE-ENCRYPT toàn bộ data đã lưu. Kế hoạch cẩn thận.**

**Bước 1: Triển khai dual-read**
```typescript
// src/common/crypto/wallet-crypto.service.ts
@Injectable()
export class WalletCryptoService {
  constructor(@Inject('WALLET_ENCRYPTION_KEYS') private keys: { old: string; new: string }) {}

  decrypt(ciphertext: Buffer): Buffer {
    // Try new key first
    try {
      return this.decryptWith(ciphertext, this.keys.new);
    } catch {
      // Fallback to old key (during transition)
      return this.decryptWith(ciphertext, this.keys.old);
    }
  }

  encrypt(plaintext: Buffer): Buffer {
    // Always use new key on write
    return this.encryptWith(plaintext, this.keys.new);
  }
}
```

**Bước 2: Background re-encrypt job**
```typescript
// src/jobs/reencrypt-wallet-credentials.job.ts
@Injectable()
export class ReencryptJob {
  @Cron('0 2 * * *')  // 2 AM daily
  async run() {
    const users = await this.users.findUnreencrypted();
    for (const user of users) {
      const plaintext = this.crypto.decrypt(user.binanceCreds);  // Try old → new
      await this.users.update(user.id, {
        binanceCreds: this.crypto.encrypt(plaintext),  // Write with new
      });
    }
  }
}
```

**Bước 3: Sau khi backfill xong (target 24-48h)**
- Drop `WALLET_ENCRYPTION_KEY_OLD` from env
- Remove fallback in `decrypt()`

### 6. PayOS / Cloudinary / SMTP / Binance testnet

**PayOS:**
1. <https://payos.vn/> → Login → My apps → chọn app hiện tại
2. Settings → Regenerate API Key + Checksum Key
3. Update `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` trên VPS
4. Update webhook config nếu cần
5. Test 1 giao dịch end-to-end

**Cloudinary:**
1. <https://console.cloudinary.com/> → Settings → Security
2. **Regenerate API Secret** → copy giá trị mới
3. Update `CLOUDINARY_API_SECRET` trên VPS
4. Test 1 upload ảnh

**SMTP (Gmail App Password):**
1. <https://myaccount.google.com/apppasswords>
2. Tạo app password mới → revoke cái cũ
3. Update `SMTP_PASS` trên VPS
4. Test gửi 1 email

**Binance testnet:**
1. <https://testnet.binance.vision/> → API Management
2. **Delete** key bị leak → **Create new**
3. Update `BINANCE_TESTNET_API_KEY` / `_SECRET` trên VPS

---

## Rotation Schedule Tracker

| Secret | Last rotated | Next rotation | Owner |
|---|---|---|---|
| GCP Firebase SA | TBD | +90 days | TBD |
| ETH Hot Wallet | TBD | +90 days | TBD |
| TRON Hot Wallet | TBD | +90 days | TBD |
| JWT_SECRET | TBD | +90 days | TBD |
| Postgres password | TBD | +90 days | TBD |
| Redis password | TBD | +90 days | TBD |
| WALLET_ENCRYPTION_KEY | TBD | +180 days | TBD |
| SEED_DATA_ENCRYPTION_KEY | TBD | +180 days | TBD |
| BINANCE_CREDENTIALS_ENCRYPTION_KEY | TBD | +180 days | TBD |
| PayOS keys | TBD | +180 days | TBD |
| Cloudinary secret | TBD | +180 days | TBD |
| SMTP password | TBD | +180 days | TBD |
| Binance testnet | TBD | +365 days | TBD |
| CAS_SECRET_KEY | TBD | +365 days | TBD |
| Dev admin password | TBD | +90 days | TBD |

---

## Rotation Checklist Template

Khi rotate bất kỳ secret nào:

```
[ ] Secret được generate bằng script (không tự nghĩ ra)
[ ] Length phù hợp với loại (32 hex / 64 hex / 44 base64 / UUID)
[ ] Backup giá trị cũ vào vault mã hóa (GCP Secret Manager backup)
[ ] Update value trên production server (.env.production)
[ ] Restart service
[ ] Smoke-test tính năng liên quan
[ ] Xóa giá trị cũ từ nhà cung cấp (GCP key, Cloudinary secret, etc.)
[ ] Xóa giá trị cũ khỏi clipboard + scratch files
[ ] Cập nhật "Last rotated" trong bảng ở trên
[ ] Ghi log vào docs/security/rotation-log.md (date, secret, by who)
```

---

*Khi có sự cố (leak), BỎ QUA schedule và rotate NGAY.*
