#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Same as generate-secrets.sh but for PowerShell on Windows.
# Run: pwsh scripts/generate-secrets.ps1
# ─────────────────────────────────────────────────────────────────────────────

function Rand-Base64($bytes) {
    $b = New-Object byte[] $bytes
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
    [Convert]::ToBase64String($b)
}
function Rand-Hex($bytes) {
    $b = New-Object byte[] $bytes
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
    ([BitConverter]::ToString($b) -replace '-','').ToLower()
}
function Rand-Uuid() {
    [guid]::NewGuid().ToString()
}

Write-Host "# ─── A. CORE SECRETS (general-purpose) ──────────────────────────────────────"
Write-Host "CORE_DB_PASSWORD=`"$(Rand-Base64 32)`""
Write-Host "REDIS_PASSWORD=`"$(Rand-Base64 32)`""
Write-Host "MARKET_TS_PASSWORD=`"$(Rand-Base64 32)`""
Write-Host "JWT_SECRET=`"$(Rand-Base64 64)`""

Write-Host ""
Write-Host "# ─── B. ENCRYPTION KEYS (must be 64 hex chars / 32 bytes for AES-256) ──────"
Write-Host "WALLET_ENCRYPTION_KEY=`"$(Rand-Hex 32)`""
Write-Host "SEED_DATA_ENCRYPTION_KEY=`"$(Rand-Hex 32)`""
Write-Host "BINANCE_CREDENTIALS_ENCRYPTION_KEY=`"$(Rand-Hex 32)`""

Write-Host ""
Write-Host "# ─── C. PAYMENT ─────────────────────────────────────────────────────────────"
Write-Host "PAYOS_CHECKSUM_KEY=`"$(Rand-Hex 32)`""

Write-Host ""
Write-Host "# ─── D. INTERNAL ────────────────────────────────────────────────────────────"
Write-Host "CAS_SECRET_KEY=`"$(Rand-Uuid)`""

Write-Host ""
Write-Host "✅ All secrets generated. Copy into your VPS .env.production file."
Write-Host "⚠️  Never commit the file that contains these values."
