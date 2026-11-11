import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, gt, or, sql } from 'drizzle-orm';
import type { TransactionContext } from '@/common/types/transaction-context';
import { newUuid } from '@/common/utils/uuid.util';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { currencies } from '@/db/schema/currencies';
import { wallets } from '@/db/schema/wallets';
import { type DbExecutor, getTransaction } from '@/db/transaction-context';
import type { WalletRecord, WalletWithCurrencyRecord } from '@/modules/wallets/contracts';
import type { WalletRepositoryPort } from '@/modules/wallets/domain/ports';

type WalletRow = Record<string, unknown>;

/**
 * Infrastructure: Wallet persistence on Drizzle.
 *
 * The balance write path stays in raw SQL because the `FOR UPDATE` lock plus
 * the `available + delta >= 0` guard are load-bearing invariants: the
 * conditional `UPDATE ... RETURNING` is what makes concurrent debits safe.
 */
@Injectable()
export class WalletRepositoryImpl implements WalletRepositoryPort {
  private readonly logger = new Logger(WalletRepositoryImpl.name);

  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async findByUser(userId: string, includeZero: boolean = true): Promise<WalletWithCurrencyRecord[]> {
    const rows = await this.db
      .select({
        wallet_id: wallets.wallet_id,
        user_id: wallets.user_id,
        currency_id: wallets.currency_id,
        available: wallets.available,
        frozen: wallets.frozen,
        updated_at: wallets.updated_at,
        currency_symbol: currencies.symbol,
        currency_name: currencies.name,
      })
      .from(wallets)
      .innerJoin(currencies, eq(currencies.currency_id, wallets.currency_id))
      .where(
        and(
          eq(wallets.user_id, userId),
          includeZero
            ? sql`TRUE`
            : or(gt(wallets.available, '0'), gt(wallets.frozen, '0')),
        ),
      )
      .orderBy(currencies.symbol);

    return (rows as unknown as WalletRow[]).map((row) => ({
      ...this.mapRowToWallet(row),
      currency_symbol: String(row.currency_symbol ?? ''),
      currency_name: String(row.currency_name ?? ''),
    }));
  }

  async findByUserCurrency(
    userId: string,
    currencyId: string,
    ctx?: TransactionContext,
  ): Promise<WalletRecord | null> {
    const executor = ctx ? getTransaction(ctx) : this.db;
    const rows = await executor
      .select({
        wallet_id: wallets.wallet_id,
        user_id: wallets.user_id,
        currency_id: wallets.currency_id,
        available: wallets.available,
        frozen: wallets.frozen,
        updated_at: wallets.updated_at,
      })
      .from(wallets)
      .where(and(eq(wallets.user_id, userId), eq(wallets.currency_id, currencyId)))
      .limit(1);

    return rows[0] ? this.mapRowToWallet(rows[0]) : null;
  }

  async getOrCreateForUpdate(
    userId: string,
    currencyId: string,
    ctx: TransactionContext,
  ): Promise<WalletRecord> {
    const executor = getTransaction(ctx);
    let row = await this.selectForUpdate(executor, userId, currencyId);

    if (!row) {
      await executor
        .insert(wallets)
        .values({
          wallet_id: newUuid(),
          user_id: userId,
          currency_id: currencyId,
          available: '0',
          frozen: '0',
        })
        .onConflictDoNothing();
      row = await this.selectForUpdate(executor, userId, currencyId);
    }

    if (!row) {
      this.logger.error(
        `getOrCreateForUpdate: wallet still null after insert. userId=${userId}, currencyId=${currencyId}`,
      );
      throw new Error('Failed to get or create wallet');
    }

    return this.mapRowToWallet(row);
  }

  async applyBalanceDelta(
    walletId: string,
    deltaAvailable: string,
    deltaFrozen: string,
    ctx: TransactionContext,
  ): Promise<WalletRecord> {
    const executor = getTransaction(ctx);
    // The conditional update is the anti-negative-balance guard: if the
    // resulting balance would drop below zero, no row is updated and the
    // statement returns nothing.
    const result = await executor.execute<WalletRow>(sql`
      UPDATE wallets
      SET available = available + ${deltaAvailable}::numeric,
          frozen = frozen + ${deltaFrozen}::numeric,
          updated_at = NOW()
      WHERE wallet_id = ${walletId}
        AND available + ${deltaAvailable}::numeric >= 0
        AND frozen + ${deltaFrozen}::numeric >= 0
      RETURNING wallet_id, user_id, currency_id, available, frozen, updated_at
    `);

    const updated = result.rows[0];
    if (!updated) {
      throw new Error('Insufficient balance or wallet not found');
    }

    return this.mapRowToWallet(updated);
  }

  async findWalletPairs(
    limit: number = 100,
  ): Promise<Array<{ userId: string; currencyId: string }>> {
    const safeLimit = Math.min(Math.max(limit, 1), 1000);
    const rows = await this.db
      .select({ user_id: wallets.user_id, currency_id: wallets.currency_id })
      .from(wallets)
      .groupBy(wallets.user_id, wallets.currency_id)
      .orderBy(sql`MAX(${wallets.updated_at}) DESC`)
      .limit(safeLimit);

    return (rows as unknown as WalletRow[]).map((row) => ({
      userId: String(row.user_id ?? ''),
      currencyId: String(row.currency_id ?? ''),
    }));
  }

  async transaction<R>(fn: (ctx: TransactionContext) => Promise<R>): Promise<R> {
    return await this.db.transaction(async (tx) => {
      const ctx: TransactionContext = tx as unknown as TransactionContext;
      return await fn(ctx);
    });
  }

  private async selectForUpdate(
    executor: DbExecutor,
    userId: string,
    currencyId: string,
  ): Promise<WalletRow | null> {
    const result = await executor.execute<WalletRow>(sql`
      SELECT wallet_id, user_id, currency_id, available, frozen, updated_at
      FROM wallets
      WHERE user_id = ${userId} AND currency_id = ${currencyId}
      LIMIT 1
      FOR UPDATE
    `);
    return result.rows[0] ?? null;
  }

  private mapRowToWallet(row: WalletRow): WalletRecord {
    return {
      wallet_id: String(row.wallet_id ?? ''),
      user_id: String(row.user_id ?? ''),
      currency_id: String(row.currency_id ?? ''),
      available: String(row.available ?? '0'),
      frozen: String(row.frozen ?? '0'),
      updated_at: row.updated_at as Date,
    };
  }
}
