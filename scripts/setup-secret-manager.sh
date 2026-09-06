#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Setup GCP Secret Manager for kryptos-core backend
# Run once per environment (dev / staging / prod)
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

PROJECT="${GOOGLE_CLOUD_PROJECT:-kryptos-core-418c7}"
SA_EMAIL="firebase-adminsdk-fbsvc@${PROJECT}.iam.gserviceaccount.com"
ENV="${1:-prod}"  # dev | staging | prod

echo "→ Setting up Secret Manager for project=${PROJECT}, env=${ENV}"

# ─── 1. Enable API ────────────────────────────────────────────────────────────
echo "→ Enabling Secret Manager API…"
gcloud services enable secretmanager.googleapis.com --project="${PROJECT}"

# ─── 2. Create secrets ───────────────────────────────────────────────────────
create_or_update_secret() {
  local name="$1"
  local description="$2"
  echo "  → ${name}"
  if ! gcloud secrets describe "${name}" --project="${PROJECT}" &>/dev/null; then
    gcloud secrets create "${name}" \
      --replication-policy=automatic \
      --project="${PROJECT}" \
      --labels="env=${ENV},managed-by=bootstrap" \
      --description="${description}"
  fi
}

create_or_update_secret "core-db-password"                 "Postgres password (kryptos-core user)"
create_or_update_secret "market-ts-password"               "TimescaleDB password"
create_or_update_secret "redis-password"                   "Redis password"
create_or_update_secret "jwt-secret"                       "JWT signing secret"
create_or_update_secret "cas-secret-key"                   "CAS internal secret"
create_or_update_secret "wallet-encryption-key"            "AES-256 hex key for treasury wallet config payloads"
create_or_update_secret "seed-data-encryption-key"         "AES-256 hex key for seed data"
create_or_update_secret "binance-credentials-encryption-key" "AES-256 hex key for per-user Binance API creds"
create_or_update_secret "payos-api-key"                    "PayOS API key"
create_or_update_secret "payos-checksum-key"               "PayOS checksum key"
create_or_update_secret "payos-client-id"                  "PayOS client ID"
create_or_update_secret "cloudinary-api-secret"            "Cloudinary API secret"
create_or_update_secret "smtp-pass"                        "SMTP password"
create_or_update_secret "binance-testnet-api-key"          "Binance testnet API key"
create_or_update_secret "binance-testnet-api-secret"       "Binance testnet API secret"
create_or_update_secret "tron-grid-api-key"                "TronGrid API key"
create_or_update_secret "reown-project-id"                 "Reown (WalletConnect) project ID"
create_or_update_secret "vilao-api-key"                    "Vilao AI PAT"

# ─── 3. Grant access ─────────────────────────────────────────────────────────
echo "→ Granting secretmanager.secretAccessor to ${SA_EMAIL}…"
for secret in $(gcloud secrets list --project="${PROJECT}" --format="value(name)"); do
  gcloud secrets add-iam-policy-binding "${secret}" \
    --project="${PROJECT}" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="roles/secretmanager.secretAccessor" \
    --condition=None 2>/dev/null || true
done

# ─── 4. Print next steps ─────────────────────────────────────────────────────
cat <<EOF

✅ Done. Next steps:

1. Populate each secret with a value:
     echo -n "<value>" | gcloud secrets versions add <secret-name> --data-file=- --project=${PROJECT}

   Or use scripts/generate-secrets.sh to generate fresh values first.

2. Set environment variables on the runtime:
     export USE_SECRET_MANAGER=true
     export GOOGLE_CLOUD_PROJECT=${PROJECT}

3. Verify by running app:
     npm run start:prod
   Logs should show "Secrets loaded: 18/18 (failures: 0)"

4. Add rotation reminder to docs/security/secret-rotation.md
EOF
