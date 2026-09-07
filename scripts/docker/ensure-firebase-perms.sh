#!/usr/bin/env bash
# ensure-firebase-perms.sh — fix host-side permissions for firebase-service-account.json
# before `docker compose up` so that the nestjs user (uid 1001) inside the
# container can read the file (compose bind mount does NOT remap ownership).
#
# Usage:
#   ./scripts/docker/ensure-firebase-perms.sh         # chmod 644 if missing
#   ./scripts/docker/ensure-firebase-perms.sh --check # report only, no fix
#
# Cross-platform notes:
#   - On Linux/macOS host: chmod 644 works as expected.
#   - On Windows host (Docker Desktop WSL2): the file is in the WSL2 filesystem
#     with POSIX bits; chmod 644 still works. If the file is on the Windows
#     filesystem (/mnt/c/...), chmod may be a no-op — in that case mount the
#     repo into the WSL2 filesystem first (e.g. clone inside \\wsl$\...).
#
# Exit codes:
#   0 — file is readable by uid 1001 (or --check passed)
#   1 — file missing
#   2 — file not readable by uid 1001 and not auto-fixed

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
TARGET="${REPO_ROOT}/firebase-service-account.json"
TARGET_UID=1001

CHECK_ONLY=false
if [[ "${1:-}" == "--check" ]]; then
    CHECK_ONLY=true
fi

if [[ ! -f "${TARGET}" ]]; then
    echo "ERROR: ${TARGET} does not exist." >&2
    echo "       Copy your service-account JSON here, or rotate the key per" >&2
    echo "       docs/security/incidents/2026-09-07-secret-leak.md." >&2
    exit 1
fi

# Probe readability for target uid using sudo -u if available, else stat-based
# fallback. stat -c '%U' gives the owner username; we then check group/world bits.
CURRENT_MODE="$(stat -c '%a' "${TARGET}" 2>/dev/null || stat -f '%Lp' "${TARGET}")"
CURRENT_OWNER_UID="$(stat -c '%u' "${TARGET}" 2>/dev/null || stat -f '%u' "${TARGET}")"

echo "firebase-service-account.json current mode=${CURRENT_MODE} owner_uid=${CURRENT_OWNER_UID}"

READABLE=false
if [[ "${CURRENT_OWNER_UID}" == "${TARGET_UID}" ]]; then
    READABLE=true
elif (( CURRENT_MODE % 100 >= 40 )); then  # group read
    READABLE=true
elif (( CURRENT_MODE % 10 >= 4 )); then   # world read
    READABLE=true
fi

if [[ "${READABLE}" == true ]]; then
    echo "OK: file is readable by uid ${TARGET_UID}."
    exit 0
fi

if [[ "${CHECK_ONLY}" == true ]]; then
    echo "FAIL: file is NOT readable by uid ${TARGET_UID}."
    exit 2
fi

echo "Fixing permissions: chmod 644 ${TARGET}"
chmod 644 "${TARGET}"
NEW_MODE="$(stat -c '%a' "${TARGET}" 2>/dev/null || stat -f '%Lp' "${TARGET}")"
echo "New mode=${NEW_MODE}"
echo "Done. You can now run ./scripts/docker/up.sh"
