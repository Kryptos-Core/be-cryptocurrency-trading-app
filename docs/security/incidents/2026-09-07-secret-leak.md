# Security Incident Timeline — Secret Leak (2026-09-07)

> **Status:** Ongoing
> **Severity:** CRITICAL
> **Lead:** TBD
> **Last updated:** 2026-09-07

---

## Tóm tắt (Executive Summary)

Ngày 2026-09-07, phát hiện repo `be-cryptocurrency-trading-app` đã từng chứa `firebase-service-account.json` (GCP Service Account private key) trong git history, cùng với nhiều secret khác trong `.env` đã bị xóa tại commit `5c15ba68` nhưng vẫn còn trong lịch sử.

Trước khi chuyển repo sang private, các blob này có khả năng đã được:
- Google/Bing/DuckDuckGo index
- Lưu trong GitHub Archive (BigQuery dataset)
- Forked bởi người dùng bên ngoài
- Scrape bởi attacker tool như `gitrob`, `trufflehog`

**Kết luận: tất cả secret trong bảng dưới PHẢI được coi là compromised.**

---

## Timeline

| Thời điểm | Sự kiện | Người phát hiện |
|---|---|---|
| **2026-03-18** | Commit `20b0560` đầu tiên thêm `.env` có chứa secret thật | (dev commit) |
| **2026-03 ~ 2026-09** | 37+ commit chạm vào `.env`, leak ETH/TRON/JWT/DB/Payos/Cloudinary/SMTP/CAS keys | — |
| **Trước 2026-09-07** | Commit nào đó thêm `firebase-service-account.json` vào tracked files | — |
| **2026-09-07 (1h sáng UTC+7)** | Security review tự động phát hiện file đang tracked tại HEAD `2b2a93c` | Automated scanner |
| **2026-09-07** | Repo chuyển từ public → private | Owner |
| **2026-09-07** | `SECURITY_INCIDENT_RUNBOOK.md` được tạo | Automated |
| **2026-09-07** | Bắt đầu credential rotation (Phase 1) | — |

---

## Phạm vi kỹ thuật

### File nguy hiểm được tracked
| File path | SHA-1 (blob) | Lần đầu thấy | Lần cuối thấy | Status |
|---|---|---|---|---|
| `firebase-service-account.json` | `a8491ae11134eb6ce9a53aa52e2503a258d6f998` | (cần grep history) | HEAD `2b2a93c` | **STILL PUBLIC** (pre-private) |

### Secret bị leak qua lịch sử `.env`
| Biến | Giá trị leak | Mức độ |
|---|---|---|
| `JWT_SECRET` | `f62626af6d4995c1435f7df916e57252` | CRITICAL |
| `CORE_DB_PASSWORD` | `3038a6b0ee1f1bc62c8e9de7f9e9adc1` | CRITICAL |
| `REDIS_PASSWORD` | `426361bcd24b8f76e66b4a748c155d87` | CRITICAL |
| `MARKET_TS_PASSWORD` | (chưa trích) | HIGH |
| `WALLET_ENCRYPTION_KEY` | `ee85d61cb8d9b9e1943c5d3d0397f84b0b1cf5068328057f8b739df3c97a1948` | CRITICAL |
| `SEED_DATA_ENCRYPTION_KEY` | (chưa trích) | HIGH |
| `BINANCE_CREDENTIALS_ENCRYPTION_KEY` | (chưa trích) | CRITICAL |
| `PAYOS_API_KEY` | `071a27e9...` | HIGH |
| `PAYOS_CHECKSUM_KEY` | `51fa3cf2...` | HIGH |
| `CLOUDINARY_API_SECRET` | `0HBy0MCybVtkxkVmKypqgLN53cI` | HIGH |
| `SMTP_PASS` | `blxpszjxoizvoyyh` | HIGH |
| `BINANCE_TESTNET_API_KEY` / `_SECRET` | (2 cặp) | MEDIUM |
| `TRON_GRID_API_KEY` | (chưa trích) | HIGH |
| `VILAO_API_KEY` | (chưa trích) | MEDIUM |
| `CAS_SECRET_KEY` | `41c8db38-...` | MEDIUM |
| Dev admin `password` (trong `gen_hash2.js`) | `DevAdmin123` | MEDIUM |
| ETH hot wallet private key | `0x85ef5bab...07a7` | **CRITICAL — funds at risk** |
| TRON hot wallet private key | `27b0a19f...78fa` | **CRITICAL — funds at risk** |

### GCP Service Account
- Email: `firebase-adminsdk-fbsvc@kryptos-core-418c7.iam.gserviceaccount.com`
- Project: `kryptos-core-418c7`
- Key ID: `c67c2e7081c50dffb30b22dbc46425049c278fc6`
- Status: **NEEDS ROTATION IMMEDIATELY**

---

## Tác động (Impact Assessment)

### Tài chính
- ETH + TRON hot wallet private key đã bị public → **attacker có toàn quyền sweep**
- WALLET_ENCRYPTION_KEY bị leak → attacker có thể giải mã ciphertext API Binance của mọi user trong DB
- PayOS API key bị leak → attacker có thể tạo payment URL giả, đánh cắp tiền nạp của user

### Bảo mật
- GCP Service Account có quyền admin Firebase → attacker có thể:
  - Đọc/ghi Firestore
  - Issue custom JWT cho bất kỳ user
  - Gửi push notification giả
- Postgres password → attacker có thể:
  - Đọc toàn bộ DB (user, transaction, KYC data)
  - Xóa/encrypt dữ liệu (ransomware)
- JWT_SECRET → attacker forge được bất kỳ token nào

### Reputation
- Nếu attack xảy ra: mất niềm tin user, có thể bị tống tiền, GDPR violation (data breach)
- Chi phí khắc phục ước tính: 5-15 ngày engineering + chi phí rotate hạ tầng

---

## Hành động đã thực hiện (Containment)

- [x] 2026-09-07: Repo chuyển từ public → private (giảm scrape mới)
- [x] 2026-09-07: File `firebase-service-account.json` untrack qua `git rm --cached`
- [x] 2026-09-07: Backup file secret ra `d:\Sources\deploy-vps\_SECRET_BACKUPS_2026-09-07\`
- [x] 2026-09-07: Tạo `.gitleaks.toml` ngăn leak tương lai
- [x] 2026-09-07: Tạo `.pre-commit-config.yaml` cho local hook
- [x] 2026-09-07: Tạo GitHub Actions workflow `secret-scan.yml`
- [x] 2026-09-07: Tạo helper scripts `generate-secrets.sh` / `.ps1`
- [ ] **(pending)** Rotate GCP key trên Cloud Console
- [ ] **(pending)** Drain + rotate ETH/TRON wallets
- [ ] **(pending)** Rotate Postgres + Redis + JWT
- [ ] **(pending)** Re-encrypt user Binance credentials với key mới
- [ ] **(pending)** Rotate PayOS/Cloudinary/SMTP/Binance/CAS
- [ ] **(pending)** git-filter-repo purge history
- [ ] **(pending)** Force-push to origin
- [ ] **(pending)** GitHub Support purge request
- [ ] **(pending)** Secret Scanning + Push Protection enable

---

## Kế hoạch khắc phục (Recovery)

Xem chi tiết trong `SECURITY_INCIDENT_RUNBOOK.md`.

### Ngắn hạn (1-7 ngày)
1. Rotate tất cả credential (Phase 1)
2. Purge git history (Phase 2)
3. Enable GitHub Secret Scanning (Phase 3)

### Dài hạn (1-4 tuần)
1. Migrate toàn bộ secret sang GCP Secret Manager (Phase 4.3)
2. Thêm KMS-managed encryption cho per-user credentials
3. Implement automated secret rotation policy
4. Add monitoring + alerting cho suspicious access

---

## Bài học kinh nghiệm (Lessons Learned)

### Cộng hợp (What went well)
- Automated scanner phát hiện được issue (nếu đã có)
- Repo đã chuyển private kịp thời

### Cần cải thiện (What went wrong)
- **Không có pre-commit hook**: developer có thể commit secret thoải mái
- **Không có Secret Scanning alert**: GitHub đã có thể cảnh báo sớm nhưng không được enable
- **Không có .env.example discipline**: developer commit `.env` thay vì chỉ `.env.example`
- **Không có secret rotation policy**: cùng một key dùng 6+ tháng
- **Không có canary secret**: một token test có thể giúp phát hiện scraper sớm

### Hành động phòng ngừa (Preventive measures)
- Bắt buộc pre-commit hook cho mọi dev
- CI phải fail khi phát hiện secret
- Tất cả secret phải nằm trong Secret Manager, không có local `.env`
- Quarterly rotation drill để đảm bảo quy trình hoạt động
- Quarterly secret-scan audit trên toàn bộ repo

---

## Liên hệ khẩn cấp

- GCP Security: <https://console.cloud.google.com/security>
- GitHub Support: <https://support.github.com/contact?tags=rrs-secret-leak>
- PayOS support: <https://payos.vn/support>
- (Điền thêm các contact nội bộ)

---

*Tài liệu này sẽ được cập nhật khi có thêm thông tin.*
