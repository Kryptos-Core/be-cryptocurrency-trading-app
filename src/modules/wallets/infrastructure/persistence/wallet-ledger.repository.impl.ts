import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import type { TransactionContext } from '@/common/types/transaction-context';
import { newUuid } from '@/common/utils/uuid.util';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { walletLedgers, wallets } from '@/db/schema/wallets';
import { getTransaction } from '@/db/transaction-context';
import type {
  WalletLedgerDirection,
  WalletLedgerRecord,
  WalletLedgerRefType,
} from '@/modules/wallets/contracts';
import type { LedgerEntryInput, WalletLedgerRepositoryPort } from '@/modules/wallets/domain/ports';

/**
 * Infrastructure: Wallet ledger persistence on Drizzle.
 */
@Injectable()
export class WalletLedgerRepositoryImpl implements WalletLedgerRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async createEntry(entry: LedgerEntryInput, ctx?: TransactionContext): Promise<WalletLedgerRecord> {
    const executor = ctx ? getTransaction(ctx) : this.db;

    const walletRows = await executor
      .select({ wallet_id: wallets.wallet_id })
      .from(wallets)
      .where(and(eq(wallets.user_id, entry.userId), eq(wallets.currency_id, entry.currencyId)))
      .limit(1);
    const walletId = walletRows[0]?.wallet_id;
    if (!walletId) {
      throw new Error('Failed to create wallet ledger entry');
    }

    const created = await executor
      .insert(walletLedgers)
      .values({
        ledger_id: newUuid(),
        user_id: entry.userId,
        currency_id: entry.currencyId,
        wallet_id: walletId,
        ref_type: entry.refType as WalletLedgerRefType,
        ref_id: String(entry.refId),
        direction: entry.direction,
        amount: entry.amount,
        balance_after: entry.balanceAfter,
      })
      .returning();

    const row = created[0];
    if (!row) {
      throw new Error('Failed to create wallet ledger entry');
    }

    return this.mapRowToLedger(row);
  }

  async findRecentByUserAndCurrency(
    userId: string,
    currencyId: string,
    limit: number = 100,
  ): Promise<
    Array<{
      ref_type: WalletLedgerRefType;
      ref_id: number;
      direction: WalletLedgerDirection;
      amount: string;
      created_at: Date;
    }>
  > {
    const rows = await this.db
      .select({
        ref_type: walletLedgers.ref_type,
        ref_id: walletLedgers.ref_id,
        direction: walletLedgers.direction,
        amount: walletLedgers.amount,
        created_at: walletLedgers.created_at,
      })
      .from(walletLedgers)
      .where(and(eq(walletLedgers.user_id, userId), eq(walletLedgers.currency_id, currencyId)))
      .orderBy(desc(walletLedgers.created_at))
      .limit(limit);

    return rows.map((r) => ({
      ref_type: String(r.ref_type ?? '') as WalletLedgerRefType,
      ref_id: Number(r.ref_id ?? 0),
      direction: String(r.direction ?? '') as WalletLedgerDirection,
      amount: String(r.amount ?? '0'),
      created_at:
        r.created_at instanceof Date ? r.created_at : new Date(String(r.created_at ?? '')),
    }));
  }

  async createDoubleEntry(
    base: Omit<LedgerEntryInput, 'direction'>,
    ctx?: TransactionContext,
  ): Promise<[WalletLedgerRecord, WalletLedgerRecord]> {
    const credit = await this.createEntry({ ...base, direction: 'CREDIT' }, ctx);
    const debit = await this.createEntry({ ...base, direction: 'DEBIT' }, ctx);
    return [credit, debit];
  }

  private mapRowToLedger(row: Record<string, unknown>): WalletLedgerRecord {
    return {
      ledger_id: String(row.ledger_id ?? ''),
      user_id: String(row.user_id ?? ''),
      currency_id: String(row.currency_id ?? ''),
      wallet_id: String(row.wallet_id ?? ''),
      ref_type: String(row.ref_type ?? '') as WalletLedgerRefType,
      ref_id: String(row.ref_id ?? ''),
      direction: String(row.direction ?? '') as WalletLedgerDirection,
      amount: String(row.amount ?? '0'),
      balance_after: String(row.balance_after ?? '0'),
      created_at: row.created_at as Date,
    };
  }
}
