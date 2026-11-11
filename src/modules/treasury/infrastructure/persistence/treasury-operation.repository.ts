import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { OnchainTxStatus } from '@/common/enums';
import { calcSkip } from '@/common/utils/pagination.util';
import { newUuid } from '@/common/utils/uuid.util';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { onchainTransactions } from '@/db/schema/blockchain';
import type { ChainDbValue } from '@/db/schema/chain-values';
import type {
  OnchainTransactionStatusValue,
  OnchainTransactionTypeValue,
  TreasuryOperationStatusValue,
  TreasuryOperationTypeValue,
} from '@/db/schema/enums';
import { transactionWallets, treasuryOperations } from '@/db/schema/treasury';
import type {
  DomainPartial,
  TreasuryMainWalletChain,
  TreasuryOperationRecord,
} from '@/modules/treasury';
import type { TreasuryOperationRepositoryPort } from '../../domain/ports';
import type { ListTreasuryOperationsDto } from '../../dto';

type TreasuryOperationType = 'SWEEP' | 'FUND';
type TreasuryOperationRow = typeof treasuryOperations.$inferSelect;
type TransactionWalletRow = typeof transactionWallets.$inferSelect;

const NON_TERMINAL_STATUSES = ['PENDING', 'PROCESSING', 'TX_BROADCAST'] as const;

@Injectable()
export class TreasuryOperationRepository implements TreasuryOperationRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async createPendingOperation(params: {
    type: TreasuryOperationType;
    chain: TreasuryMainWalletChain;
    fromWalletId: string | null;
    toWalletId: string | null;
    amount: string;
    asset?: 'NATIVE' | 'USDT_TRC20';
    actorUserId: string;
  }): Promise<TreasuryOperationRecord> {
    const [created] = await this.db
      .insert(treasuryOperations)
      .values({
        operation_id: newUuid(),
        type: params.type as TreasuryOperationTypeValue,
        chain: params.chain as ChainDbValue,
        from_wallet_id: params.fromWalletId,
        to_wallet_id: params.toWalletId,
        amount: params.amount,
        asset: params.asset ?? 'NATIVE',
        tx_hash: null,
        onchain_tx_id: null,
        status: 'PENDING' as TreasuryOperationStatusValue,
        actor_user_id: params.actorUserId,
        failure_reason: null,
        completed_at: null,
      })
      .returning();
    if (!created) {
      throw new Error('Failed to create treasury operation');
    }
    return this.mapRowToRecord(created);
  }

  async findByOperationIdWithWallets(
    operationId: string,
  ): Promise<TreasuryOperationRecord | null> {
    const rows = await this.db
      .select({
        operation: treasuryOperations,
        from_wallet: transactionWallets,
      })
      .from(treasuryOperations)
      .leftJoin(transactionWallets, eq(treasuryOperations.from_wallet_id, transactionWallets.wallet_id))
      .where(eq(treasuryOperations.operation_id, operationId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;

    // Second join for the destination wallet.
    const toRows = await this.db
      .select()
      .from(transactionWallets)
      .where(eq(transactionWallets.wallet_id, row.operation.to_wallet_id ?? ''))
      .limit(1);

    return this.mapRowToRecord(row.operation, row.from_wallet, toRows[0] ?? null);
  }

  async findByOperationId(operationId: string): Promise<TreasuryOperationRecord | null> {
    const rows = await this.db
      .select()
      .from(treasuryOperations)
      .where(eq(treasuryOperations.operation_id, operationId))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  /** Also update findActiveDuplicateOperation to include TX_BROADCAST in non-terminal states */
  async findActiveDuplicateOperation(params: {
    type: TreasuryOperationType;
    walletId: string;
    asset: 'NATIVE' | 'USDT_TRC20';
    amount: string;
    actorUserId: string;
  }): Promise<TreasuryOperationRecord | null> {
    const walletColumn =
      params.type === 'FUND' ? treasuryOperations.to_wallet_id : treasuryOperations.from_wallet_id;
    const rows = await this.db
      .select()
      .from(treasuryOperations)
      .where(
        and(
          eq(treasuryOperations.type, params.type),
          eq(treasuryOperations.asset, params.asset),
          eq(treasuryOperations.amount, params.amount),
          eq(treasuryOperations.actor_user_id, params.actorUserId),
          inArray(treasuryOperations.status, [...NON_TERMINAL_STATUSES]),
          eq(walletColumn, params.walletId),
        ),
      )
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  /** Count Fund/Sweep rows still in-flight for this transaction wallet (either side). */
  async countNonTerminalForWallet(walletId: string): Promise<number> {
    const rows = await this.db
      .select({ value: count() })
      .from(treasuryOperations)
      .where(
        and(
          inArray(treasuryOperations.status, [...NON_TERMINAL_STATUSES]),
          or(
            eq(treasuryOperations.from_wallet_id, walletId),
            eq(treasuryOperations.to_wallet_id, walletId),
          ),
        ),
      );
    return Number(rows[0]?.value ?? 0);
  }

  async updateByOperationId(
    operationId: string,
    partial: DomainPartial<TreasuryOperationRecord>,
  ): Promise<void> {
    const { operation_id: _ignored, from_wallet: _f, to_wallet: _t, ...rest } = partial;
    await this.db
      .update(treasuryOperations)
      .set(rest)
      .where(eq(treasuryOperations.operation_id, operationId));
  }

  async listWithFilters(filter: ListTreasuryOperationsDto): Promise<{
    items: TreasuryOperationRecord[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const offset = calcSkip(page, limit);

    const conditions = [
      // Operations that have a tx_hash are already shown as on-chain transactions.
      // Exclude them here to prevent duplicate display between "Operations" and "Transactions" tabs.
      sql`NOT (${treasuryOperations.status} = 'COMPLETED' AND ${treasuryOperations.tx_hash} IS NOT NULL)`,
    ];
    if (filter.chain) conditions.push(eq(treasuryOperations.chain, filter.chain));
    if (filter.type) conditions.push(eq(treasuryOperations.type, filter.type));
    if (filter.status) conditions.push(eq(treasuryOperations.status, filter.status));
    if (filter.q) {
      const pattern = `%${filter.q}%`;
      conditions.push(
        sql`(${treasuryOperations.tx_hash} ILIKE ${pattern} OR ${treasuryOperations.operation_id} ILIKE ${pattern})`,
      );
    }

    const rows = await this.db
      .select({
        operation: treasuryOperations,
        from_wallet: transactionWallets,
      })
      .from(treasuryOperations)
      .leftJoin(transactionWallets, eq(treasuryOperations.from_wallet_id, transactionWallets.wallet_id))
      .where(and(...conditions))
      .orderBy(desc(treasuryOperations.created_at))
      .offset(offset)
      .limit(limit);

    const countRows = await this.db
      .select({ value: count() })
      .from(treasuryOperations)
      .where(and(...conditions));
    const total = Number(countRows[0]?.value ?? 0);

    const toWalletIds = rows
      .map((row) => row.operation.to_wallet_id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);
    const toWallets = toWalletIds.length
      ? await this.db
          .select()
          .from(transactionWallets)
          .where(inArray(transactionWallets.wallet_id, toWalletIds))
      : [];
    const toWalletById = new Map(toWallets.map((wallet) => [wallet.wallet_id, wallet]));

    const items = rows.map((row) =>
      this.mapRowToRecord(
        row.operation,
        row.from_wallet,
        row.operation.to_wallet_id
          ? (toWalletById.get(row.operation.to_wallet_id) ?? null)
          : null,
      ),
    );

    return { items, total, page, limit };
  }

  /**
   * Atomic persist: new on-chain row + operation completed fields (treasury Fund/Sweep success path).
   * Idempotent: skips onchain_tx insert if the row already exists (e.g. Bull retry after successful finalize).
   */
  async finalizeSuccessWithOnchainTx(params: {
    operation: TreasuryOperationRecord;
    fromAddress: string;
    toAddress: string;
    txHash: string;
    amount: string;
  }): Promise<void> {
    const { operation, fromAddress, toAddress, txHash, amount } = params;
    await this.db.transaction(async (tx) => {
      const existing = await tx
        .select({ tx_id: onchainTransactions.tx_id })
        .from(onchainTransactions)
        .where(
          and(
            eq(onchainTransactions.chain, operation.chain),
            eq(onchainTransactions.tx_hash, txHash),
            eq(onchainTransactions.log_index, 0),
          ),
        )
        .limit(1);

      if (existing[0]) {
        await tx
          .update(treasuryOperations)
          .set({
            status: 'COMPLETED' as TreasuryOperationStatusValue,
            amount,
            tx_hash: txHash,
            onchain_tx_id: existing[0].tx_id,
            completed_at: new Date(),
            failure_reason: null,
          })
          .where(eq(treasuryOperations.operation_id, operation.operation_id));
        return;
      }

      const txId = newUuid();
      const now = new Date();
      await tx.insert(onchainTransactions).values({
        tx_id: txId,
        user_id: operation.actor_user_id,
        linked_wallet_id: null,
        treasury_operation_id: operation.operation_id,
        chain: operation.chain as ChainDbValue,
        type: operation.type as OnchainTransactionTypeValue,
        tx_hash: txHash,
        log_index: 0,
        from_address: fromAddress,
        to_address: toAddress,
        amount,
        confirmations: 1,
        status: OnchainTxStatus.COMPLETED as OnchainTransactionStatusValue,
        confirmed_at: now,
        credited_currency_id: null,
        credited_amount: null,
        conversion_rate: null,
      });

      await tx
        .update(treasuryOperations)
        .set({
          status: 'COMPLETED' as TreasuryOperationStatusValue,
          amount,
          tx_hash: txHash,
          onchain_tx_id: txId,
          completed_at: new Date(),
          failure_reason: null,
        })
        .where(eq(treasuryOperations.operation_id, operation.operation_id));
    });
  }

  async findOnchainTreasuryLeg(
    chain: ChainDbValue,
    txHash: string,
    logIndex: number,
  ): Promise<{ treasury_operation_id: string | null } | null> {
    const rows = await this.db
      .select({ treasury_operation_id: onchainTransactions.treasury_operation_id })
      .from(onchainTransactions)
      .where(
        and(
          eq(onchainTransactions.chain, chain),
          eq(onchainTransactions.tx_hash, txHash),
          eq(onchainTransactions.log_index, logIndex),
        ),
      )
      .limit(1);
    if (!rows[0]) {
      return null;
    }
    return { treasury_operation_id: rows[0].treasury_operation_id };
  }

  /**
   * Atomic: set broadcast_idempotency_key + status=TX_BROADCAST only if currently
   * in PENDING or PROCESSING state (prevents double-broadcast on concurrent retries).
   * Returns true if the row was updated, false if already past this stage.
   */
  async setBroadcastIdempotencyKey(operationId: string, key: string): Promise<boolean> {
    const updated = await this.db
      .update(treasuryOperations)
      .set({ status: 'TX_BROADCAST' as TreasuryOperationStatusValue, broadcast_idempotency_key: key })
      .where(
        and(
          eq(treasuryOperations.operation_id, operationId),
          inArray(treasuryOperations.status, ['PENDING', 'PROCESSING']),
        ),
      )
      .returning({ operation_id: treasuryOperations.operation_id });
    return updated.length > 0;
  }

  /** Find operations stuck in TX_BROADCAST for longer than olderThanMinutes. */
  async findStaleTxBroadcastOperations(
    olderThanMinutes: number,
  ): Promise<TreasuryOperationRecord[]> {
    const cutoff = new Date(Date.now() - olderThanMinutes * 60 * 1000);
    const rows = await this.db
      .select()
      .from(treasuryOperations)
      .where(
        and(
          eq(treasuryOperations.status, 'TX_BROADCAST'),
          sql`${treasuryOperations.updated_at} < ${cutoff}`,
        ),
      )
      .orderBy(asc(treasuryOperations.updated_at));
    return rows.map((row) => this.mapRowToRecord(row));
  }

  private mapRowToRecord(
    row: TreasuryOperationRow,
    fromWallet?: TransactionWalletRow | null,
    toWallet?: TransactionWalletRow | null,
  ): TreasuryOperationRecord {
    return {
      operation_id: row.operation_id,
      type: row.type,
      chain: row.chain,
      from_wallet_id: row.from_wallet_id ?? null,
      to_wallet_id: row.to_wallet_id ?? null,
      amount: row.amount,
      asset: row.asset as TreasuryOperationRecord['asset'],
      tx_hash: row.tx_hash ?? null,
      onchain_tx_id: row.onchain_tx_id ?? null,
      status: row.status,
      broadcast_idempotency_key: row.broadcast_idempotency_key ?? null,
      actor_user_id: row.actor_user_id,
      failure_reason: row.failure_reason ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
      completed_at: row.completed_at ?? null,
      from_wallet: fromWallet ? this.mapRelation(fromWallet) : null,
      to_wallet: toWallet ? this.mapRelation(toWallet) : null,
    };
  }

  private mapRelation(wallet: TransactionWalletRow): TreasuryOperationRecord['from_wallet'] {
    return {
      wallet_id: wallet.wallet_id,
      chain: wallet.chain,
      address: wallet.address,
      purpose: wallet.purpose,
      encrypted_private_key: wallet.encrypted_private_key,
      label: wallet.label ?? null,
      is_active: wallet.is_active,
      is_default_user_deposit: wallet.is_default_user_deposit,
      default_set_at: wallet.default_set_at ?? null,
      created_at: wallet.created_at,
      updated_at: wallet.updated_at,
    };
  }
}
