# dependency-cruiser allowlist
#
# Format:
#   - from: <path>
#     to:   <path>
#     reason: <why this is OK>
#     expiry: <ISO date>
#
# Comments start with `#`. Allowlisted pairs are excluded from the
# forbidden-dependencies check.
#
# Use `npm run lint:depcruise` to see pending violations.
#
# Example:
# - from: 'src/modules/legacy/domain/services/foo.service.ts'
#   to:   '@nestjs/common'
#   reason: 'legacy module pending refactor (tracked in PROJ-1234)'
#   expiry: '2026-12-31'
