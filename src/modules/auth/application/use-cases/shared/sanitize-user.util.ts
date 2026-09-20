import type { UserRecord } from '@/modules/users/contracts';

export function sanitizeAuthUser(user: UserRecord): Partial<UserRecord> {
  const { password_hash, two_fa_secret, ...sanitized } = user;
  return sanitized;
}
