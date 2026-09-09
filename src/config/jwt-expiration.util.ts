/**
 * Helpers for parsing JWT_EXPIRATION env values into the strict
 * `StringValue` type expected by `@nestjs/jwt`'s `SignOptions.expiresIn`.
 *
 * The `StringValue` type comes from the `ms` package and only accepts
 * strings shaped like `${number}<unit>` where unit ∈ `ms | s | m | h | d`.
 *
 * Anything else (or `undefined`) is normalised to the supplied fallback
 * (default: `'24h'`).
 */

/**
 * Subset of `ms`'s `StringValue` we accept at runtime. Kept as a string
 * union so this file does not need a hard dependency on `ms`'s types —
 * the value is ultimately forwarded to `jsonwebtoken` which performs the
 * real validation.
 */
const JWT_EXPIRATION_PATTERN = /^\d+(ms|s|m|h|d)$/;

/**
 * Parse a raw `JWT_EXPIRATION` value into a `StringValue` accepted by
 * `@nestjs/jwt`. Throws a configuration-friendly error if the value is
 * present but does not match the supported pattern — failing fast at
 * boot is preferable to discovering an invalid token lifetime at runtime.
 *
 * @param raw      Value from `ConfigService.get('JWT_EXPIRATION')`
 * @param fallback Default value used when `raw` is undefined / empty (default: `'24h'`)
 */
export function parseJwtExpiration(
  raw: string | undefined | null,
  fallback: string = '24h',
): string {
  const candidate = raw?.trim() ?? '';
  if (candidate === '') {
    return fallback;
  }
  if (!JWT_EXPIRATION_PATTERN.test(candidate)) {
    throw new Error(
      `Invalid JWT_EXPIRATION='${raw}'. Expected pattern \\d+(ms|s|m|h|d) — for example "24h", "30m", "86400s".`,
    );
  }
  return candidate;
}

/**
 * Convenience type guard so callers can branch on validity without
 * throwing. Mirrors the runtime check in `parseJwtExpiration`.
 */
export function isValidJwtExpiration(raw: string | undefined | null): boolean {
  if (!raw) {
    return false;
  }
  return JWT_EXPIRATION_PATTERN.test(raw.trim());
}
