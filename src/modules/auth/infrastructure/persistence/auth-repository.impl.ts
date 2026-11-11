import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { linkedWallets } from '@/db/schema/blockchain';
import type { ChainDbValue } from '@/db/schema/chain-values';
import { users } from '@/db/schema/users';
import type { AuthRepositoryPort } from '@/modules/auth/domain/ports';
import type { UserRecord } from '@/modules/users';

/**
 * Auth Repository Implementation — PostgreSQL-native persistence.
 * Implements AuthRepositoryPort from domain layer.
 */
@Injectable()
export class AuthRepositoryImpl implements AuthRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async findByLinkedWallet(chain: string, address: string): Promise<UserRecord | null> {
    const rows = await this.db
      .select()
      .from(users)
      .innerJoin(linkedWallets, eq(linkedWallets.user_id, users.user_id))
      .where(
        and(
          eq(linkedWallets.chain, chain as ChainDbValue),
          eq(linkedWallets.address, address),
          eq(linkedWallets.status, 'VERIFIED'),
        ),
      )
      .orderBy(sql`${linkedWallets.linked_at} ASC NULLS LAST, ${linkedWallets.created_at} ASC`)
      .limit(1);

    return (rows[0] as unknown as UserRecord | undefined) ?? null;
  }

  async createWalletOnlyUser(
    userId: string,
    email: string,
    passwordHash: string,
    chain: string,
    address: string,
  ): Promise<UserRecord> {
    return this.db.transaction(async (tx) => {
      await tx.insert(users).values({
        user_id: userId,
        email: email.toLowerCase(),
        password_hash: passwordHash,
        status: 'ACTIVE',
        role: 'TRADER',
        two_fa_enabled: 0,
        identity_verified: 0,
        email_verified: 0,
      });

      await tx
        .insert(linkedWallets)
        .values({
          link_id: userId,
          user_id: userId,
          chain: chain as ChainDbValue,
          address,
          status: 'VERIFIED',
          linked_at: new Date(),
        })
        .onConflictDoUpdate({
          target: [linkedWallets.user_id, linkedWallets.chain, linkedWallets.address],
          set: {
            status: 'VERIFIED',
            linked_at: new Date(),
          },
        });

      const created = await tx.select().from(users).where(eq(users.user_id, userId)).limit(1);
      const createdUser = (created[0] as unknown as UserRecord | undefined) ?? null;
      if (!createdUser) {
        throw new Error(`Created wallet-only user ${userId} was not found`);
      }
      return createdUser;
    });
  }

  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    await this.db
      .update(users)
      .set({ password_hash: passwordHash })
      .where(eq(users.user_id, userId));
  }

  async setTwoFaEnabled(userId: string, enabled: boolean): Promise<number> {
    // `email_verified` is only promoted when 2FA is switched on — the legacy
    // `CASE WHEN $2 = 1 THEN 1 ELSE email_verified END` semantics.
    const rows = await this.db
      .update(users)
      .set({
        two_fa_enabled: enabled ? 1 : 0,
        email_verified: enabled ? 1 : sql`${users.email_verified}`,
      })
      .where(eq(users.user_id, userId))
      .returning({ user_id: users.user_id });
    return rows.length;
  }
}
