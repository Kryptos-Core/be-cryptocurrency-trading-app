import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, isNull, sql } from 'drizzle-orm';
import type { TransactionContext } from '@/common/types/transaction-context';
import { calcSkip } from '@/common/utils/pagination.util';
import { newUuid } from '@/common/utils/uuid.util';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { depositMatchRequests, onchainTransactions } from '@/db/schema/blockchain';
import type { ChainDbValue } from '@/db/schema/chain-values';
import type {
  OnchainTransactionAssetValue,
  OnchainTransactionStatusValue,
  OnchainTransactionTypeValue,
  WalletLedgerRefTypeValue,
} from '@/db/schema/enums';
import { users } from '@/db/schema/users';
import { walletLedgers, wallets } from '@/db/schema/wallets';
import { getTransaction } from '@/db/transaction-context';
import type {
  BlockchainOnchainTransactionRecord,
  BlockchainOnchainTransactionWriteInput,
} from '@/modules/blockchain/contracts';
import type {
  AdminUnmatchedDepositFilters,
  AdminUnmatchedDepositRowDto,
  AdminWithdrawalDetailDto,
  AdminWithdrawalFilters,
  AdminWithdrawalRowDto,
  OnchainTransactionRepositoryPort,
  OnchainTxRowDto,
} from '@/modules/blockchain/domain/ports';

type OnchainTxRow = typeof onchainTransactions.$inferSelect;

const TX_ROW_COLUMNS = {
  tx_id: onchainTransactions.tx_id,
  chain: onchainTransactions.chain,
  type: onchainTransactions.type,
  tx_hash: onchainTransactions.tx_hash,
  from_address: onchainTransactions.from_address,
  to_address: onchainTransactions.to_address,
  amount: onchainTransactions.amount,
  status: onchainTransactions.status,
  confirmations: onchainTransactions.confirmations,
  created_at: onchainTransactions.created_at,
  confirmed_at: onchainTransactions.confirmed_at,
  credited_currency_id: onchainTransactions.credited_currency_id,
  credited_amount: onchainTransactions.credited_amount,
  conversion_rate: onchainTransactions.conversion_rate,
};

/**
 * Infrastructure: Onchain Transaction Repository (Drizzle)
 * Implements OnchainTransactionRepositoryPort — contains all persistence logic
 * for onchain_transactions table previously scattered across services.
 */
@Injectable()
export class OnchainTransactionRepository implements OnchainTransactionRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async findByChainAndTxHash(
    chain: ChainDbValue,
    txHash: string,
    logIndex: number = 0,
  ): Promise<BlockchainOnchainTransactionRecord | null> {
    const rows = await this.db
      .select()
      .from(onchainTransactions)
      .where(
        and(
          eq(onchainTransactions.chain, chain),
          eq(onchainTransactions.tx_hash, txHash),
          eq(onchainTransactions.log_index, logIndex),
        ),
      )
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findByIdAndUserId(
    txId: string,
    userId: string,
  ): Promise<BlockchainOnchainTransactionRecord | null> {
    const rows = await this.db
      .select()
      .from(onchainTransactions)
      .where(and(eq(onchainTransactions.tx_id, txId), eq(onchainTransactions.user_id, userId)))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findByUserPaginated(
    userId: string,
    filters: { type?: string; chain?: ChainDbValue; status?: string },
    limit: number,
    offset: number,
  ): Promise<{ items: BlockchainOnchainTransactionRecord[]; total: number }> {
    const conditions = [eq(onchainTransactions.user_id, userId)];
    if (filters.type) conditions.push(eq(onchainTransactions.type, filters.type as OnchainTransactionTypeValue));
    if (filters.chain) conditions.push(eq(onchainTransactions.chain, filters.chain as ChainDbValue));
    if (filters.status) conditions.push(eq(onchainTransactions.status, filters.status as OnchainTransactionStatusValue));

    const rows = await this.db
      .select()
      .from(onchainTransactions)
      .where(and(...conditions))
      .orderBy(desc(onchainTransactions.created_at))
      .offset(offset)
      .limit(limit);

    const countRows = await this.db
      .select({ value: count() })
      .from(onchainTransactions)
      .where(and(...conditions));
    const total = Number(countRows[0]?.value ?? 0);

    return { items: rows.map((row) => this.mapRowToRecord(row)), total };
  }

  async create(
    data: Partial<BlockchainOnchainTransactionRecord>,
  ): Promise<BlockchainOnchainTransactionRecord> {
    const [created] = await this.db
      .insert(onchainTransactions)
      .values(this.buildInsertValues(data))
      .returning();
    if (!created) {
      throw new Error('Failed to create onchain transaction');
    }
    return this.mapRowToRecord(created);
  }

  async createWithinTransaction(
    ctx: TransactionContext,
    data: Partial<BlockchainOnchainTransactionRecord>,
  ): Promise<BlockchainOnchainTransactionRecord> {
    const [created] = await getTransaction(ctx)
      .insert(onchainTransactions)
      .values(this.buildInsertValues(data))
      .returning();
    if (!created) {
      throw new Error('Failed to create onchain transaction');
    }
    return this.mapRowToRecord(created);
  }

  async updateStatus(
    txId: string,
    status: string,
    extra?: Record<string, unknown>,
  ): Promise<void> {
    await this.db
      .update(onchainTransactions)
      .set(this.buildStatusUpdate(status, extra))
      .where(eq(onchainTransactions.tx_id, txId));
  }

  async updateStatusWithinTransaction(
    ctx: TransactionContext,
    txId: string,
    status: string,
    extra?: Record<string, unknown>,
  ): Promise<void> {
    await getTransaction(ctx)
      .update(onchainTransactions)
      .set(this.buildStatusUpdate(status, extra))
      .where(eq(onchainTransactions.tx_id, txId));
  }

  async updateWithTxHash(txId: string, txHash: string, status: string): Promise<void> {
    await this.db
      .update(onchainTransactions)
      .set({
        tx_hash: txHash,
        status: status as OnchainTransactionStatusValue,
      })
      .where(eq(onchainTransactions.tx_id, txId));
  }

  async findPendingWithdrawals(
    limit: number,
  ): Promise<BlockchainOnchainTransactionRecord[]> {
    const rows = await this.db
      .select()
      .from(onchainTransactions)
      .where(
        and(
          eq(onchainTransactions.type, 'WITHDRAWAL' as OnchainTransactionTypeValue),
          eq(onchainTransactions.status, 'PENDING' as OnchainTransactionStatusValue),
        ),
      )
      .orderBy(sql`${onchainTransactions.created_at} ASC`)
      .limit(limit);
    return rows.map((row) => this.mapRowToRecord(row));
  }

  async updateCreditInfo(txId: string, creditTxId: string, creditedAt: Date): Promise<void> {
    await this.db
      .update(onchainTransactions)
      .set({ credited_currency_id: creditTxId, confirmed_at: creditedAt })
      .where(eq(onchainTransactions.tx_id, txId));
  }

  async findById(txId: string): Promise<BlockchainOnchainTransactionRecord | null> {
    const rows = await this.db
      .select()
      .from(onchainTransactions)
      .where(eq(onchainTransactions.tx_id, txId))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async updateCreditConversion(
    txId: string,
    creditCurrencyId: string,
    creditAmount: string,
    conversionRate: string,
  ): Promise<void> {
    await this.db
      .update(onchainTransactions)
      .set({
        credited_currency_id: creditCurrencyId,
        credited_amount: creditAmount,
        conversion_rate: conversionRate,
      })
      .where(eq(onchainTransactions.tx_id, txId));
  }

  async updateCreditConversionWithinTransaction(
    ctx: TransactionContext,
    txId: string,
    creditCurrencyId: string,
    creditAmount: string,
    conversionRate: string,
  ): Promise<void> {
    await getTransaction(ctx)
      .update(onchainTransactions)
      .set({
        credited_currency_id: creditCurrencyId,
        credited_amount: creditAmount,
        conversion_rate: conversionRate,
      })
      .where(eq(onchainTransactions.tx_id, txId));
  }

  async updateAfterManualApproval(
    txId: string,
    txHash: string | null,
    fromAddress: string,
    status: string,
    confirmedAt: Date | null,
  ): Promise<void> {
    await this.db
      .update(onchainTransactions)
      .set({
        tx_hash: txHash,
        from_address: fromAddress,
        status: status as OnchainTransactionStatusValue,
        confirmations: 0,
        confirmed_at: confirmedAt,
      })
      .where(eq(onchainTransactions.tx_id, txId));
  }

  async findPendingManualWithdrawals(
    limit: number,
  ): Promise<BlockchainOnchainTransactionRecord[]> {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const rows = await this.db
      .select()
      .from(onchainTransactions)
      .where(
        and(
          eq(onchainTransactions.type, 'WITHDRAWAL' as OnchainTransactionTypeValue),
          eq(onchainTransactions.status, 'PENDING' as OnchainTransactionStatusValue),
          isNull(onchainTransactions.tx_hash),
        ),
      )
      .orderBy(sql`${onchainTransactions.created_at} ASC`)
      .limit(safeLimit);
    return rows.map((row) => this.mapRowToRecord(row));
  }

  async findConfirmingWithdrawals(
    limit: number,
  ): Promise<BlockchainOnchainTransactionRecord[]> {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const rows = await this.db
      .select()
      .from(onchainTransactions)
      .where(
        and(
          eq(onchainTransactions.type, 'WITHDRAWAL' as OnchainTransactionTypeValue),
          eq(onchainTransactions.status, 'CONFIRMING' as OnchainTransactionStatusValue),
          sql`${onchainTransactions.tx_hash} IS NOT NULL`,
        ),
      )
      .orderBy(sql`${onchainTransactions.created_at} ASC`)
      .limit(safeLimit);
    return rows.map((row) => this.mapRowToRecord(row));
  }

  /**
   * Mark withdrawals stuck in CONFIRMING without a tx_hash as FAILED.
   * These are orphaned records where the blockchain tx was never recorded.
   * Returns the count of updated rows.
   */
  async markOrphanConfirmingAsFailed(): Promise<number> {
    const updated = await this.db
      .update(onchainTransactions)
      .set({ status: 'FAILED', confirmed_at: new Date() })
      .where(
        and(
          eq(onchainTransactions.type, 'WITHDRAWAL' as OnchainTransactionTypeValue),
          eq(onchainTransactions.status, 'CONFIRMING' as OnchainTransactionStatusValue),
          isNull(onchainTransactions.tx_hash),
        ),
      )
      .returning({ tx_id: onchainTransactions.tx_id });
    return updated.length;
  }

  async setMatchedUser(
    ctx: TransactionContext,
    txId: string,
    userId: string,
    status: string,
  ): Promise<void> {
    await getTransaction(ctx)
      .update(onchainTransactions)
      .set({ user_id: userId, status: status as OnchainTransactionStatusValue })
      .where(eq(onchainTransactions.tx_id, txId));
  }

  // ─── Read-model queries ─────────────────────────────────────────────────

  async listByUser(userId: string, limit: number): Promise<OnchainTxRowDto[]> {
    const rows = await this.db
      .select(TX_ROW_COLUMNS)
      .from(onchainTransactions)
      .where(
        and(
          eq(onchainTransactions.user_id, userId),
          sql`${onchainTransactions.type} NOT IN ('FUND', 'SWEEP')`,
        ),
      )
      .orderBy(desc(onchainTransactions.created_at))
      .limit(limit);

    return rows.map((row) => this.mapTxRow(row));
  }

  async getByIdAndUser(userId: string, txId: string): Promise<OnchainTxRowDto | null> {
    const rows = await this.db
      .select(TX_ROW_COLUMNS)
      .from(onchainTransactions)
      .where(and(eq(onchainTransactions.tx_id, txId), eq(onchainTransactions.user_id, userId)))
      .limit(1);

    return rows[0] ? this.mapTxRow(rows[0]) : null;
  }

  async listAdminWithdrawals(
    filters: AdminWithdrawalFilters,
  ): Promise<{ data: AdminWithdrawalRowDto[]; total: number; page: number; limit: number }> {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;
    const skip = calcSkip(page, limit);

    const conditions = [eq(onchainTransactions.type, 'WITHDRAWAL')];
    if (filters.userId) conditions.push(eq(onchainTransactions.user_id, filters.userId));
    if (filters.status) conditions.push(eq(onchainTransactions.status, filters.status as OnchainTransactionStatusValue));
    if (filters.chain) conditions.push(eq(onchainTransactions.chain, filters.chain as ChainDbValue));
    if (filters.dateFrom) {
      conditions.push(sql`${onchainTransactions.created_at} >= ${filters.dateFrom}`);
    }
    if (filters.dateTo) {
      conditions.push(sql`${onchainTransactions.created_at} <= ${`${filters.dateTo} 23:59:59`}`);
    }
    if (filters.search?.trim()) {
      const s = `%${filters.search.trim()}%`;
      conditions.push(
        sql`(${users.email} ILIKE ${s}
          OR ${users.first_name} ILIKE ${s}
          OR ${users.last_name} ILIKE ${s}
          OR ${onchainTransactions.to_address} ILIKE ${s}
          OR ${onchainTransactions.tx_id} ILIKE ${s}
          OR ${onchainTransactions.tx_hash} ILIKE ${s})`,
      );
    }

    const rows = await this.db
      .select({
        ...TX_ROW_COLUMNS,
        user_id: onchainTransactions.user_id,
        user_email: users.email,
        user_first_name: users.first_name,
        user_last_name: users.last_name,
      })
      .from(onchainTransactions)
      .leftJoin(users, eq(onchainTransactions.user_id, users.user_id))
      .where(and(...conditions))
      .orderBy(desc(onchainTransactions.created_at))
      .limit(limit)
      .offset(skip);

    const countRows = await this.db
      .select({ value: count() })
      .from(onchainTransactions)
      .leftJoin(users, eq(onchainTransactions.user_id, users.user_id))
      .where(and(...conditions));
    const total = Number(countRows[0]?.value ?? 0);

    const data = rows.map((row) => ({
      ...this.mapTxRow(row),
      userId: String(row.user_id ?? ''),
      userEmail: row.user_email ?? null,
      userFirstName: row.user_first_name ?? null,
      userLastName: row.user_last_name ?? null,
    }));

    return { data, total, page, limit };
  }

  async getAdminWithdrawalDetail(txId: string): Promise<AdminWithdrawalDetailDto | null> {
    const rows = await this.db
      .select({
        ...TX_ROW_COLUMNS,
        user_id: onchainTransactions.user_id,
        linked_wallet_id: onchainTransactions.linked_wallet_id,
        user_email: users.email,
        user_first_name: users.first_name,
        user_last_name: users.last_name,
      })
      .from(onchainTransactions)
      .leftJoin(users, eq(onchainTransactions.user_id, users.user_id))
      .where(and(eq(onchainTransactions.tx_id, txId), eq(onchainTransactions.type, 'WITHDRAWAL')))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    let userWalletBalance: string | null = null;
    try {
      const walletRows = await this.db
        .select({ available: wallets.available, frozen: wallets.frozen })
        .from(wallets)
        .where(eq(wallets.user_id, row.user_id ?? ''))
        .limit(1);
      const w = walletRows[0];
      if (w) {
        const avail = Number(w.available ?? 0);
        const froz = Number(w.frozen ?? 0);
        userWalletBalance = String(avail + froz);
      }
    } catch {
      // ignore — non-critical enrichment
    }

    return {
      ...this.mapTxRow(row),
      userId: String(row.user_id ?? ''),
      linkedWalletId: row.linked_wallet_id ?? null,
      userEmail: row.user_email ?? null,
      userFirstName: row.user_first_name ?? null,
      userLastName: row.user_last_name ?? null,
      userWalletBalance,
    };
  }

  async getWithdrawalStats(): Promise<{
    pendingCount: number;
    pendingTotalByChain: Record<string, string>;
  }> {
    const rows = await this.db
      .select({
        chain: onchainTransactions.chain,
        cnt: count(),
        total: sql<string>`COALESCE(SUM(CAST(${onchainTransactions.amount} AS DECIMAL(36,18))), 0)`,
      })
      .from(onchainTransactions)
      .where(
        and(
          eq(onchainTransactions.type, 'WITHDRAWAL' as OnchainTransactionTypeValue),
          eq(onchainTransactions.status, 'PENDING' as OnchainTransactionStatusValue),
        ),
      )
      .groupBy(onchainTransactions.chain);

    let pendingCount = 0;
    const pendingTotalByChain: Record<string, string> = {};

    for (const row of rows) {
      pendingCount += Number(row.cnt ?? 0);
      const chain = row.chain as string;
      if (chain) {
        pendingTotalByChain[chain] = String(row.total ?? '0');
      }
    }

    return { pendingCount, pendingTotalByChain };
  }

  async listAdminUnmatchedDeposits(
    filters: AdminUnmatchedDepositFilters,
  ): Promise<{ data: AdminUnmatchedDepositRowDto[]; total: number; page: number; limit: number }> {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;
    const skip = calcSkip(page, limit);

    const conditions = [eq(onchainTransactions.status, 'UNMATCHED' as OnchainTransactionStatusValue)];
    if (filters.chain) conditions.push(eq(onchainTransactions.chain, filters.chain as ChainDbValue));
    if (filters.dateFrom) {
      conditions.push(sql`${onchainTransactions.created_at} >= ${filters.dateFrom}`);
    }
    if (filters.dateTo) {
      conditions.push(sql`${onchainTransactions.created_at} <= ${`${filters.dateTo} 23:59:59`}`);
    }
    if (filters.search?.trim()) {
      const s = `%${filters.search.trim()}%`;
      conditions.push(
        sql`(${onchainTransactions.from_address} ILIKE ${s}
          OR ${onchainTransactions.tx_hash} ILIKE ${s}
          OR ${onchainTransactions.tx_id} ILIKE ${s})`,
      );
    }

    const rows = await this.db
      .select({
        ...TX_ROW_COLUMNS,
        user_id: onchainTransactions.user_id,
        pending_match_id: depositMatchRequests.match_id,
        pending_match_requested_user_id: depositMatchRequests.requested_user_id,
      })
      .from(onchainTransactions)
      .leftJoin(
        depositMatchRequests,
        and(
          eq(depositMatchRequests.tx_id, onchainTransactions.tx_id),
          eq(depositMatchRequests.status, 'PENDING'),
        ),
      )
      .where(and(...conditions))
      .orderBy(desc(onchainTransactions.created_at))
      .limit(limit)
      .offset(skip);

    const countRows = await this.db
      .select({ value: count() })
      .from(onchainTransactions)
      .where(and(...conditions));
    const total = Number(countRows[0]?.value ?? 0);

    const data = rows.map((row) => ({
      ...this.mapTxRow(row),
      userId: row.user_id ? String(row.user_id) : null,
      pendingMatchId: row.pending_match_id ? String(row.pending_match_id) : null,
      pendingMatchRequestedUserId: row.pending_match_requested_user_id
        ? String(row.pending_match_requested_user_id)
        : null,
    }));

    return { data, total, page, limit };
  }

  async setHighRiskFlag(txId: string, flag: string): Promise<void> {
    await this.db
      .update(onchainTransactions)
      .set({ high_risk_flag: flag, risk_flags_set_at: new Date() })
      .where(eq(onchainTransactions.tx_id, txId));
  }

  async hasLedgerEntry(
    params: {
      userId: string;
      currencyId: string;
      refType: string;
      refId: number | string;
      direction: 'CREDIT' | 'DEBIT';
    },
    ctx?: TransactionContext,
  ): Promise<boolean> {
    const executor = ctx ? getTransaction(ctx) : this.db;
    const rows = await executor
      .select({ ledger_id: walletLedgers.ledger_id })
      .from(walletLedgers)
      .where(
        and(
          eq(walletLedgers.user_id, params.userId),
          eq(walletLedgers.currency_id, params.currencyId),
          eq(walletLedgers.ref_type, params.refType as WalletLedgerRefTypeValue),
          eq(walletLedgers.ref_id, String(params.refId)),
          eq(walletLedgers.direction, params.direction),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async createUnmatchedDepositWithinTransaction(
    ctx: TransactionContext,
    data: BlockchainOnchainTransactionWriteInput,
  ): Promise<BlockchainOnchainTransactionRecord | null> {
    const executor = getTransaction(ctx);

    const existing = await executor
      .select({ tx_id: onchainTransactions.tx_id })
      .from(onchainTransactions)
      .where(
        and(
          eq(onchainTransactions.chain, data.chain as ChainDbValue),
          data.tx_hash
            ? eq(onchainTransactions.tx_hash, data.tx_hash)
            : isNull(onchainTransactions.tx_hash),
          eq(onchainTransactions.log_index, data.log_index ?? 0),
        ),
      )
      .limit(1);
    if (existing[0]) return null;

    const [created] = await executor
      .insert(onchainTransactions)
      .values({
        tx_id: newUuid(),
        user_id: data.user_id ?? null,
        linked_wallet_id: data.linked_wallet_id ?? null,
        treasury_operation_id: data.treasury_operation_id ?? null,
        chain: data.chain as ChainDbValue,
        type: data.type as OnchainTransactionTypeValue,
        asset: (data.asset ?? 'NATIVE') as OnchainTransactionAssetValue,
        tx_hash: data.tx_hash ?? null,
        log_index: data.log_index ?? 0,
        from_address: data.from_address ?? null,
        to_address: data.to_address ?? '',
        amount: data.amount ?? '0',
        confirmations: data.confirmations ?? 0,
        status: data.status as OnchainTransactionStatusValue,
        confirmed_at: data.confirmed_at ?? null,
        credited_currency_id: data.credited_currency_id ?? null,
        credited_amount: data.credited_amount ?? null,
        conversion_rate: data.conversion_rate ?? null,
      })
      .returning();
    if (!created) {
      throw new Error('Failed to create unmatched deposit');
    }
    return this.mapRowToRecord(created);
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  private buildInsertValues(data: Partial<BlockchainOnchainTransactionRecord>) {
    return {
      tx_id: data.tx_id ?? newUuid(),
      user_id: data.user_id ?? null,
      linked_wallet_id: data.linked_wallet_id ?? null,
      treasury_operation_id: data.treasury_operation_id ?? null,
      chain: data.chain as ChainDbValue,
      type: data.type as OnchainTransactionTypeValue,
      asset: (data.asset ?? 'NATIVE') as OnchainTransactionAssetValue,
      tx_hash: data.tx_hash ?? null,
      log_index: data.log_index ?? 0,
      from_address: data.from_address ?? null,
      to_address: data.to_address ?? '',
      amount: data.amount ?? '0',
      confirmations: data.confirmations ?? 0,
      status: (data.status ?? 'PENDING') as OnchainTransactionStatusValue,
      confirmed_at: data.confirmed_at ?? null,
      credited_currency_id: data.credited_currency_id ?? null,
      credited_amount: data.credited_amount ?? null,
      conversion_rate: data.conversion_rate ?? null,
    };
  }

  private buildStatusUpdate(status: string, extra?: Record<string, unknown>) {
    const update: Partial<OnchainTxRow> = {
      status: status as OnchainTransactionStatusValue,
    };

    if (extra) {
      if (extra.txHash !== undefined) update.tx_hash = extra.txHash as string;
      if (extra.confirmations !== undefined) update.confirmations = extra.confirmations as number;
      if (extra.confirmed_at !== undefined) update.confirmed_at = extra.confirmed_at as Date;
      if (extra.credited_currency_id !== undefined) {
        update.credited_currency_id = extra.credited_currency_id as string;
      }
      if (extra.credited_amount !== undefined) {
        update.credited_amount = extra.credited_amount as string;
      }
      if (extra.conversion_rate !== undefined) {
        update.conversion_rate = extra.conversion_rate as string;
      }
    }

    return update;
  }

  private mapRowToRecord(row: OnchainTxRow): BlockchainOnchainTransactionRecord {
    return {
      tx_id: row.tx_id,
      user_id: row.user_id,
      linked_wallet_id: row.linked_wallet_id,
      chain: row.chain,
      type: row.type,
      tx_hash: row.tx_hash,
      log_index: row.log_index,
      from_address: row.from_address,
      to_address: row.to_address,
      amount: row.amount,
      confirmations: row.confirmations,
      status: row.status,
      confirmed_at: row.confirmed_at,
      credited_currency_id: row.credited_currency_id,
      credited_amount: row.credited_amount,
      conversion_rate: row.conversion_rate,
      treasury_operation_id: row.treasury_operation_id,
      asset: row.asset,
      created_at: row.created_at,
    };
  }

  private mapTxRow(r: Record<string, unknown>): OnchainTxRowDto {
    return {
      txId: String(r.tx_id ?? ''),
      chain: String(r.chain ?? ''),
      type: String(r.type ?? ''),
      txHash: r.tx_hash != null ? String(r.tx_hash) : null,
      fromAddress: String(r.from_address ?? ''),
      toAddress: String(r.to_address ?? ''),
      amount: String(r.amount ?? '0'),
      status: String(r.status ?? ''),
      confirmations: Number(r.confirmations ?? 0),
      createdAt:
        r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at ?? ''),
      confirmedAt: r.confirmed_at
        ? r.confirmed_at instanceof Date
          ? r.confirmed_at.toISOString()
          : String(r.confirmed_at)
        : null,
      creditedAmount: r.credited_amount != null ? String(r.credited_amount) : null,
      creditedCurrencyId: r.credited_currency_id != null ? String(r.credited_currency_id) : null,
      conversionRate: r.conversion_rate != null ? String(r.conversion_rate) : null,
    };
  }
}
