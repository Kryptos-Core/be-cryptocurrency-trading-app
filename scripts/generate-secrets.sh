#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Generate secrets for kryptos-core .env.production
# Run: bash scripts/generate-secrets.sh
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

b64()   { openssl rand -base64 "$1"; }
hex()   { openssl rand -hex "$1"; }
uuid()  { python -c "import uuid; print(uuid.uuid4())"; }

cat <<EOF
# ─── A. CORE SECRETS (general-purpose) ──────────────────────────────────────
CORE_DB_PASSWORD="$(b64 32)"
REDIS_PASSWORD="$(b64 32)"
MARKET_TS_PASSWORD="$(b64 32)"
JWT_SECRET="$(b64 64)"

# ─── B. ENCRYPTION KEYS (must be 64 hex chars / 32 bytes for AES-256) ──────
WALLET_ENCRYPTION_KEY="$(hex 32)"
SEED_DATA_ENCRYPTION_KEY="$(hex 32)"
BINANCE_CREDENTIALS_ENCRYPTION_KEY="$(hex 32)"

# ─── C. PAYMENT ─────────────────────────────────────────────────────────────
PAYOS_CHECKSUM_KEY="$(hex 32)"

# ─── D. INTERNAL ────────────────────────────────────────────────────────────
CAS_SECRET_KEY="$(uuid)"
EOF

echo
echo "✅ All secrets generated. Copy into your VPS .env.production file."
echo "⚠️  Never commit the file that contains these values."
