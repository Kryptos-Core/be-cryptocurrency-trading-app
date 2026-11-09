# 🚨 RUNBOOK SỰ CỐ BẢO MẬT — be-cryptocurrency-trading-app

> **Last reviewed: 2026-11-09** — verified against `docs/security/incidents/2026-09-07-secret-leak.md` (incident report), `docs/security/secret-rotation.md` (rotation playbook), `src/config/bootstrap-secrets.ts`, `src/config/env.validation.ts`, `.github/workflows/secret-scan.yml`.

**Repo**: `Kryptos-Core/be-cryptocurrency-trading-app`
**Branch**: `develop` (HEAD `2b2a93c`) — file `firebase-service-account.json` hiện đang public
**Mức độ nghiêm trọng**: **CRITICAL** — GCP key, ETH/TRON hot wallet private keys, JWT secret, thông tin đăng nhập DB, key cổng thanh toán, key CDN, mật khẩu SMTP, và key mã hóa đều đã từng được commit vào lịch sử git.
**Ngày phát hiện sự cố**: 07-09-2026

> **Trạng thái 2026-09-07:**
> - Lịch sử `.env` đã được purge khỏi repo bằng `git-filter-repo` (xem `filter-repo-work/`).
> - Tất cả secrets production đang chuyển sang GCP Secret Manager, inject qua `bootstrap-secrets.ts` lúc boot (không bake vào image).
> - GitHub Actions `secret-scan.yml` đã chạy và pass trên branch develop sau purge.
> - Chi tiết incident: [`security/incidents/2026-09-07-secret-leak.md`](security/incidents/2026-09-07-secret-leak.md).

---

## 0. Tóm tắt phạm vi

Đã được agent `security-reviewer` xác minh (commit `4ffb33d`, cộng với hơn 37 commit chạm vào `.env` trước khi `5c15ba68` xóa nó):

| # | Bí mật | Loại | Nguồn | Mức độ |
|---|---|---|---|---|
| 1 | Private key GCP Firebase Admin SDK | `firebase-adminsdk-fbsvc@kryptos-core-418c7.iam.gserviceaccount.com` | `firebase-service-account.json` (đang được track) | **CRITICAL** |
| 2 | Ethereum hot wallet private key | `0x85ef5bab...07a7` | lịch sử `.env` | **CRITICAL** |
| 3 | TRON hot wallet private key | `27b0a19f...78fa` | lịch sử `.env` | **CRITICAL** |
| 4 | JWT signing secret | `f62626af6d4995c1435f7df916e57252` | lịch sử `.env` | **CRITICAL** |
| 5 | Mật khẩu Postgres | `3038a6b0ee1f1bc62c8e9de7f9e9adc1` | lịch sử `.env` | **CRITICAL** |
| 6 | Mật khẩu Redis | `426361bcd24b8f76e66b4a748c155d87` | lịch sử `.env` | **CRITICAL** |
| 7 | WALLET_ENCRYPTION_KEY | `ee85d61cb8d9b9e1943c5d3d0397f84b0b1cf5068328057f8b739df3c97a1948` | lịch sử `.env` | **CRITICAL** |
| 8 | PayOS API key + checksum | `071a27e9...` / `51fa3cf2...` | lịch sử `.env` | CAO |
| 9 | Cloudinary API secret | `0HBy0MCybVtkxkVmKypqgLN53cI` | lịch sử `.env` | CAO |
| 10 | Mật khẩu SMTP | `blxpszjxoizvoyyh` | lịch sử `.env` | CAO |
| 11 | Binance testnet API keys (2 cặp) | nhiều giá trị | lịch sử `.env` | TRUNG BÌNH |
| 12 | CAS_SECRET_KEY | `41c8db38-...` | lịch sử `.env` | TRUNG BÌNH |
| 13 | Mật khẩu admin dev | `DevAdmin123` | lịch sử `gen_hash2.js` (đã xóa tại `2b2a93c`) | TRUNG BÌNH |

---

## Phase 1 — CẦM MÁU (rotate credential ngoài)

**⏱ Mục tiêu: trong vòng 1 giờ kể từ khi phát hiện sự cố.**

> **Làm phần này TRƯỚC khi đụng vào git.** Một khi đã rotate xong, giá trị cũ sẽ vô dụng với kẻ tấn công ngay cả khi họ scrape file trước khi bạn kịp chạy git-filter-repo.

### 1.1 Rotate GCP Firebase Admin SDK key (mục #1)

1. Mở: <https://console.cloud.google.com/iam-admin/serviceaccounts?project=kryptos-core-418c7>
2. Bấm vào `firebase-adminsdk-fbsvc@kryptos-core-418c7.iam.gserviceaccount.com`
3. Tab **Keys** → **Add Key** → **Create new key** → JSON → tải về
4. Mở file key mới, copy `private_key` và `private_key_id` mới
5. Cập nhật **môi trường production** (KHÔNG commit) với giá trị mới:
   - `FIREBASE_PROJECT_ID=kryptos-core-418c7`
   - `FIREBASE_CLIENT_EMAIL=firebase-adminsdk-fbsvc@kryptos-core-418c7.iam.gserviceaccount.com`
   - `FIREBASE_PRIVATE_KEY="<private key mới>"`
   - `FIREBASE_PRIVATE_KEY_ID=<key id mới>`
6. Khởi động lại dịch vụ production, smoke-test luồng Firebase admin auth
7. **Xóa key cũ** ngay tại tab Keys đó (key_id `c67c2e7081c50dffb30b22dbc46425049c278fc6`)
8. ✅ Tick vào checklist phía dưới: `[ ]` → `[x]`

### 1.2 Rút cạn + rotate ETH/TRON hot wallets (mục #2, #3) — **ƯU TIÊN**

> Bất kỳ ai clone repo trong khoảng từ 18-03-2026 (commit `20b0560`) đến giờ đều có key. Tiền có thể đang bị rút.

1. **Ngay lập tức**:
   - Mở ví Sepolia/ETH (ví dụ MetaMask) cho địa chỉ khớp với `85ef5bab87d805e9e4800cd2c9f22e99ac9ffae25036c9fb662d1c08f23a07a7`
   - Chuyển TOÀN BỘ số dư → ví mới (cold wallet hoặc hot wallet khác)
   - Làm tương tự với địa chỉ TRON Nile/Shasta khớp với `27b0a19f8390cef6a971ce3bf02197ba388a26d319a6bce7054972cba71678fa`
2. Sau khi chuyển xong, sinh private key mới cho hot wallet mới
3. Cập nhật môi trường production với `ETH_HOT_WALLET_PRIVATE_KEY` / `TRON_HOT_WALLET_PRIVATE_KEY` mới
4. Kiểm tra log rút tiền từ ví từ 18-03-2026 đến nay để phát hiện rút trái phép
5. ✅ Tick checklist: `[ ]` → `[x]`

### 1.3 Rotate Postgres + Redis (mục #5, #6)

1. Postgres:
   - `ALTER USER <app_user> WITH PASSWORD '<mật khẩu mới>';` trên DB production
   - Cập nhật `DB_PASSWORD` trong env production
2. Redis:
   - `CONFIG SET requirepass "<mật khẩu mới>"` (và persist vào redis.conf)
   - Cập nhật `REDIS_PASSWORD` trong env production
3. Khởi động lại dịch vụ production
4. ✅ Tick checklist: `[ ]` → `[x]`

### 1.4 Rotate JWT secret + vô hiệu hóa token hiện tại (mục #4)

> **Quan trọng**: rotate `JWT_SECRET` sẽ vô hiệu hóa TOÀN BỘ session người dùng. Người dùng sẽ phải đăng nhập lại.

1. Sinh secret mới: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
2. Cập nhật `JWT_SECRET` trong env production
3. Khởi động lại dịch vụ production
4. Tùy chọn: thêm trường `tokenVersion` vào bảng user và bump lên 1, để các token cũ bị reject ngay tầng DB
5. ✅ Tick checklist: `[ ]` → `[x]`

### 1.5 Rotate WALLET_ENCRYPTION_KEY + mã hóa lại credentials Binance đã lưu (mục #7)

> Key bị leak có thể giải mã toàn bộ ciphertext API Binance của user trong DB. Kẻ tấn công có thể lấy credentials.

1. **Kế hoạch**: dùng cửa sổ chuyển tiếp dual-key (key cũ + key mới) an toàn hơn so với cắt ngay lập tức.
2. Thêm cột mới `binance_creds_v2` (BYTEA) vào DB; giữ nguyên `binance_creds` (ciphertext cũ) trước mắt
3. Triển khai code:
   - Khi đọc: thử giải mã bằng key cũ → nếu fail, giải mã bằng key mới
   - Khi user ghi tiếp theo: mã hóa lại bằng key mới và lưu vào `binance_creds_v2`
   - Backfill: background job duyệt toàn bộ user để mã hóa lại
4. Sau khi backfill xong (mục tiêu: 24h), drop cột cũ
5. Cập nhật `WALLET_ENCRYPTION_KEY` trong env production sang giá trị mới
6. ✅ Tick checklist: `[ ]` → `[x]`

### 1.6 Rotate PayOS / Cloudinary / SMTP / Binance testnet / CAS / admin dev (mục #8–#13)

Với mỗi mục, theo tài liệu "regenerate API key" của nhà cung cấp:
- **PayOS**: <https://docs.payos.vn/> → merchant dashboard → regenerate API key + checksum key. Cập nhật env prod. Phối hợp với payment ops để cập nhật cấu hình webhook.
- **Cloudinary**: <https://console.cloudinary.com/> → Settings → Security → Regenerate API secret. Cập nhật env prod.
- **SMTP (Gmail app password)**: <https://myaccount.google.com/apppasswords> → thu hồi cái cũ + tạo cái mới. Cập nhật env prod.
- **Binance testnet**: <https://testnet.binance.vision/> → API Management → xóa key bị leak. Không ảnh hưởng production.
- **CAS_SECRET_KEY**: rotate trong env, ghi nhận mọi token đã ký bằng key cũ là không hợp lệ.
- **Mật khẩu admin dev (`DevAdmin123`)**: rotate trong mọi DB dev/staging; thông báo team dev.

✅ Tick từng mục.

---

## Phase 2 — HỦY TRACKING + XÓA KHỎI LỊCH SỬ (dọn dẹp git)

**⏱ Mục tiêu: trong vòng 24 giờ kể từ sự cố. Phối hợp với team TRƯỚC khi force-push.**

> ⚠️ **CẢNH BÁO**: Force-push sẽ làm thay đổi commit hash. **Mọi PR đang mở sẽ mất hiệu lực.** Tất cả collaborator phải re-clone hoặc rebase cẩn thận. **Phải thông báo team trước.**

### 2.1 Kiểm tra trước (chưa phá gì)

```bash
cd d:\Sources\deploy-vps\kryptos-core\be-cryptocurrency-trading-app
git status            # xác nhận chỉ có .gitignore bị sửa
git log --oneline -10 # xác nhận HEAD = 2b2a93c
```

### 2.2 Cài `git-filter-repo` (một lần)

```bash
pip install git-filter-repo
# HOẶC
brew install git-filter-repo    # macOS
choco install git-filter-repo   # Windows
```

Kiểm tra: `git filter-repo --version`

### 2.3 Sao lưu repo (bảo hiểm)

```bash
# Clone bản backup có đầy đủ lịch sử
git clone --mirror https://github.com/Kryptos-Core/be-cryptocurrency-trading-app.git \
  d:\Sources\deploy-vps\_BACKUPS\kryptos-core-mirror-$(date +%Y%m%d-%H%M).git
```

### 2.4 Thông báo collaborator (TRƯỚC khi force-push)

Gửi lên kênh team:

> Heads up — tôi sẽ force-push `develop` và `main` của `be-cryptocurrency-trading-app` vào lúc <giờ> để xóa credential bị leak khỏi lịch sử. Sau force-push:
> - Mọi PR đang mở sẽ bị đóng
> - Branch local sẽ cần: `git fetch origin && git rebase origin/develop`
> - Hoặc đơn giản là re-clone
>
> Việc dọn dẹp này là bắt buộc — vui lòng không push trong 30 phút tới.

### 2.5 Hủy tracking cục bộ (để lần sau không push nhầm)

```bash
cd d:\Sources\deploy-vps\kryptos-core\be-cryptocurrency-trading-app

# 1. Chuyển file RA khỏi working tree (giữ lại trên ổ để xử lý rotation)
mkdir -p ../_secrets-rotation-firebase-tmp
mv firebase-service-account.json ../_secrets-rotation-firebase-tmp/

# 2. Xóa khỏi index thôi (file vẫn còn trên ổ)
git rm --cached firebase-service-account.json

# 3. Kiểm tra .gitignore đã cover (đúng rồi, dòng 13)
grep -n firebase-service-account .gitignore

# 4. Stage + commit
git add .gitignore firebase-service-account.json
git commit -m "chore(security): untrack firebase-service-account.json"
```

✅ Tick checklist: `[ ]` → `[x]`

### 2.6 Xóa khỏi toàn bộ lịch sử (git-filter-repo)

```bash
# Tạo file paths-to-remove
cat > /tmp/paths-to-remove.txt <<'EOF'
firebase-service-account.json
kryptos-core-418c7-firebase-adminsdk-fbsvc-c67c2e7081.json
.env
gen_hash2.js
EOF

# QUAN TRỌNG: backup trạng thái hiện tại trước
cp -r .git /tmp/git-backup-$(date +%s)

# Chạy filter-repo (viết lại lịch sử tất cả các branch)
git filter-repo --invert-paths --paths-from-file /tmp/paths-to-remove.txt --force

# Kiểm tra firebase-service-account.json đã biến mất
git log --all --oneline -- firebase-service-account.json     # phải trắng
git rev-list --all --objects | grep firebase-service-account  # phải trắng
```

Nếu `git log` vẫn còn file, nghĩa là rename không được bắt. Thử xóa trực tiếp theo blob-id:

```bash
# Blob SHA lấy từ output trước: a8491ae11134eb6ce9a53aa52e2503a258d6f998
git filter-repo --blob-callback '
  if b"a8491ae11134eb6ce9a53aa52e2503a258d6f998" in blob.id:
    blob.skip()
' --force
```

✅ Tick checklist: `[ ]` → `[x]`

### 2.7 Sửa các commit message cũ có nhắc đến secret (tùy chọn)

```bash
git filter-repo --message-callback '
  import re
  msg = message.decode("utf-8")
  # Thay các commit message có nhắc đến secret
  msg = re.sub(r"add Firebase service account.*", "add Firebase service account [REDACTED]", msg, flags=re.IGNORECASE)
  msg = re.sub(r"add \.env.*", "add environment template [REDACTED]", msg, flags=re.IGNORECASE)
  message = msg.encode("utf-8")
' --force
```

### 2.8 Force-push lên origin (PHÁ HOẠI — phối hợp team trước)

```bash
# Fetch mọi remote ref để xác nhận phạm vi
git fetch origin --prune

# Force-push develop đã rewrite
git push origin --force --all
git push origin --force --tags
```

✅ Tick checklist: `[ ]` → `[x]`

### 2.9 Xác minh trên GitHub

1. Mở `https://github.com/Kryptos-Core/be-cryptocurrency-trading-app/blob/develop/firebase-service-account.json`
   - Phải trả về 404
2. Mở `https://github.com/Kryptos-Core/be-cryptocurrency-trading-app/commits/develop`
   - Commit hash phải khác với trước
3. Thử raw URL với SHA cũ: `https://raw.githubusercontent.com/Kryptos-Core/be-cryptocurrency-trading-app/4ffb33d/firebase-service-account.json`
   - GitHub vẫn có thể truy cập qua đường SHA cũ ~30 ngày. Xem Phase 3.

---

## Phase 3 — DỌN DẸP CẤP GITHUB (cache, fork)

**⏱ Mục tiêu: trong vòng 24 giờ, SAU KHI Phase 2 xong.**

> Kể cả sau `git filter-repo + force-push`, GitHub vẫn có thể cache blob dưới SHA cũ. Fork cũng có thể vẫn còn file.

### 3.1 Yêu cầu GitHub Support purge

1. Mở: <https://support.github.com/contact?tags=rrs-secret-leak>
2. Chọn **"I need to remove sensitive data from a public repository"**
3. Cung cấp:
   - URL repo: `https://github.com/Kryptos-Core/be-cryptocurrency-trading-app`
   - Đường dẫn file: `firebase-service-account.json` (và tùy chọn `.env`)
   - SHA commit cũ: `4ffb33d`, `20b0560`
   - Blob SHA: `a8491ae11134eb6ce9a53aa52e2503a258d6f998`
   - Lý do ngắn gọn: "Service account key + payment processor keys + wallet private keys vô tình được commit; đã rotate credentials; đã filter history; yêu cầu purge cache view."
4. GitHub sẽ phản hồi trong vòng 1-3 ngày làm việc

### 3.2 Bật Secret Scanning + Push Protection

1. Mở: `https://github.com/Kryptos-Core/be-cryptocurrency-trading-app/settings/security_analysis`
2. Bật cả bốn:
   - ✅ GitHub Advanced Security (nếu Org có license)
   - ✅ Secret scanning
   - ✅ Push protection (chặn push có chứa pattern secret đã biết)
   - ✅ Dependabot
3. Thêm pattern tùy chỉnh qua `.github/secret_scanning.yml`:
   ```yaml
   patterns:
     - pattern: '0x[a-fA-F0-9]{64}'  # ETH private key
       name: "Ethereum Private Key"
     - pattern: '[a-fA-F0-9]{64}'      # Generic 64-hex (TRON, v.v.)
       name: "Blockchain Private Key"
   ```

### 3.3 Kiểm tra fork

```bash
# Liệt kê fork qua GitHub API (read-only)
gh api /repos/Kryptos-Core/be-cryptocurrency-trading-app/forks --paginate | jq '.[].full_name'
```

Với mỗi fork, dữ liệu nằm ngoài tầm kiểm soát của bạn. Việc dọn dẹp chỉ giảm scrape tiếp theo. (Thực tế, ai có key leak thì đã có rồi; giai đoạn này chủ yếu giảm rủi ro lâu dài.)

---

## Phase 4 — NGĂN CHẶN LEAK TRONG TƯƠNG LAI

**⏱ Mục tiêu: tuần này.**

### 4.1 Thêm config `.gitleaks.toml`

Tạo `.gitleaks.toml` ở root repo:

```toml
title = "kryptos-core secrets protection"

[[rules]]
id = "ethereum-private-key"
description = "Ethereum private key"
regex = '''0x[a-fA-F0-9]{64}'''
tags = ["blockchain", "critical"]

[[rules]]
id = "tron-private-key"
description = "TRON private key (64 hex chars)"
regex = '''\b[a-fA-F0-9]{64}\b'''
tags = ["blockchain", "critical"]

[[rules]]
id = "firebase-private-key"
description = "Firebase service account private key"
regex = '''-----BEGIN PRIVATE KEY-----'''
tags = ["gcp", "critical"]

[[rules]]
id = "aws-access-key"
description = "AWS access key"
regex = '''AKIA[0-9A-Z]{16}'''
tags = ["aws", "critical"]

[[rules]]
id = "github-pat"
description = "GitHub Personal Access Token"
regex = '''ghp_[a-zA-Z0-9]{36}'''
tags = ["github", "critical"]
```

### 4.2 Thêm pre-commit hook

`.pre-commit-config.yaml`:

```yaml
repos:
  - repo: https://github.com/gitleaks/gitleaks
    rev: v8.18.0
    hooks:
      - id: gitleaks
```

Cài: `pip install pre-commit && pre-commit install`

### 4.3 Chuyển toàn bộ secret sang GCP Secret Manager

Với mỗi biến trong `.env`, tạo một entry Secret Manager:

```bash
echo -n "<giá trị>" | gcloud secrets create jwt-secret --data-file=- --project=kryptos-core-418c7
```

Cơ chế load đã implement trong `src/config/bootstrap-secrets.ts` — app tự pull secret vào
`process.env` lúc boot (trước `NestFactory.create()`), nên `ConfigService.get()` đọc được:

```typescript
// src/config/bootstrap-secrets.ts (rút gọn)
const client = new SecretManagerServiceClient();
const [version] = await client.accessSecretVersion({
  name: `projects/${projectId}/secrets/${resourceId}/versions/latest`,
});
process.env[envName] = version.payload?.data?.toString() ?? '';
```

Tên resource id được suy ra tự động từ tên biến env (vd `JWT_SECRET` → `jwt-secret`).
Danh sách secret nạp được khai báo trong `SECRET_NAMES` — thêm secret mới cần thêm entry ở đó.

### 4.4 Thêm bước CI fail khi phát hiện secret

`.github/workflows/secret-scan.yml`:

```yaml
name: secret-scan
on: [push, pull_request]
jobs:
  gitleaks:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: gitleaks/gitleaks-action@v2
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

---

## Phase 5 — REVIEW SAU SỰ CỐ

**⏱ Mục tiêu: trong vòng 1 tuần.**

### 5.1 Tài liệu timeline

Viết `docs/security/incidents/2026-09-07-secret-leak.md` với:

- Ngày/giờ phát hiện
- Cách phát hiện (ai tìm ra, bằng cách nào)
- Ngày bắt đầu lộ (commit `20b0560` ngày 18-03-2026)
- Thời gian từ lúc phát hiện đến khi cô lập
- Danh sách credential đã rotate
- Rủi ro tài chính + tổn thất thực tế (nếu có)
- Cách lịch sử đã được purge
- Mã ticket GitHub Support #
- Hành động follow-up

### 5.2 Cập nhật runbook team

Sửa `docs/security/secret-rotation.md` (tạo mới nếu chưa có) với quy trình rotate mới cho từng credential.

### 5.3 Truyền thông nội bộ team

Họp post-mortem với mọi collaborator để chia sẻ bài học:
- Luôn dùng `.env.example` + `.env` được gitignore
- Không bao giờ commit file service-account JSON
- Tại sao pre-commit hook chưa được thiết lập sẵn
- Monitoring nào có thể phát hiện sớm hơn (ví dụ GitHub secret scanning alerts)

---

## Checklist (in ra và tick)

```
Phase 1 — CẦM MÁU
[ ] 1.1  Rotate GCP Firebase Admin SDK key
[ ] 1.2  Rút cạn ETH/TRON hot wallets + rotate
[ ] 1.3  Rotate Postgres + Redis
[ ] 1.4  Rotate JWT secret + vô hiệu hóa session
[ ] 1.5  Rotate WALLET_ENCRYPTION_KEY + mã hóa lại creds đã lưu
[ ] 1.6  Rotate PayOS / Cloudinary / SMTP / Binance / CAS / admin dev

Phase 2 — HỦY TRACKING + PURGE LỊCH SỬ
[ ] 2.1  Đã tạo backup mirror
[ ] 2.2  Đã cài git-filter-repo
[ ] 2.3  Đã thông báo team (tạm dừng push 30 phút)
[ ] 2.5  Đã git rm --cached + commit untrack
[ ] 2.6  Đã chạy git filter-repo --invert-paths
[ ] 2.7  Đã sửa commit message cũ
[ ] 2.8  Đã force-push origin --all --tags
[ ] 2.9  GitHub trả về 404 cho firebase-service-account.json

Phase 3 — DỌN DẸP CẤP GITHUB
[ ] 3.1  Đã mở ticket GitHub Support (ghi số ticket ở đây: ___________)
[ ] 3.2  Đã bật Secret Scanning + Push Protection
[ ] 3.3  Đã thêm custom pattern (ETH, TRON)
[ ] 3.4  Đã kiểm tra fork

Phase 4 — NGĂN CHẶN LEAK TƯƠNG LAI
[ ] 4.1  Đã commit .gitleaks.toml
[ ] 4.2  Đã cài pre-commit hook cục bộ
[ ] 4.3  Đã migrate secret sang GCP Secret Manager
[ ] 4.4  Đã thêm workflow CI secret-scan

Phase 5 — SAU SỰ CỐ
[ ] 5.1  Đã viết tài liệu timeline
[ ] 5.2  Đã cập nhật runbook team
[ ] 5.3  Đã lên lịch họp post-mortem
```

---

## Liên hệ / Tài liệu tham khảo

- **GCP IAM**: <https://console.cloud.google.com/iam-admin/serviceaccounts?project=kryptos-core-418c7>
- **Tài liệu PayOS**: <https://docs.payos.vn/>
- **Console Cloudinary**: <https://console.cloudinary.com/>
- **GitHub Support purge**: <https://support.github.com/contact?tags=rrs-secret-leak>
- **GitHub Secret Scanning docs**: <https://docs.github.com/en/code-security/secret-scanning>
- **gitleaks**: <https://github.com/gitleaks/gitleaks>
- **git-filter-repo**: <https://github.com/newren/git-filter-repo>
- **GCP Secret Manager**: <https://cloud.google.com/secret-manager/docs>

---

*Runbook sinh ngày 07-09-2026 bởi security review tự động.*
