import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { calcSkip } from '@/common/utils/pagination.util';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { onchainTransactions } from '@/db/schema/blockchain';
import type { OnchainTransactionTypeValue } from '@/db/schema/enums';
import { treasuryOperations } from '@/db/schema/treasury';
import type { BlockchainOnchainTransactionRecord } from '@/modules/blockchain';
import type { TreasuryOnchainReadRepositoryPort } from '../../domain/ports';
import type { ListTreasuryTransactionsDto } from '../../dto';

@Injectable()
export class TreasuryOnchainReadRepository implements TreasuryOnchainReadRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async listFundSweepTransactions(filter: ListTreasuryTransactionsDto): Promise<{
    items: BlockchainOnchainTransactionRecord[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const offset = calcSkip(page, limit);

    const conditions = [inArray(onchainTransactions.type, ['SWEEP', 'FUND'] as OnchainTransactionTypeValue[])];
    if (filter.chain) conditions.push(eq(onchainTransactions.chain, filter.chain as never));
    if (filter.type) conditions.push(eq(onchainTransactions.type, filter.type as OnchainTransactionTypeValue));
    if (filter.status) conditions.push(eq(onchainTransactions.status, filter.status as never));
    if (filter.q) {
      const pattern = `%${filter.q}%`;
      conditions.push(
        sql`(${onchainTransactions.tx_hash} ILIKE ${pattern}
          OR ${onchainTransactions.tx_id} ILIKE ${pattern}
          OR ${onchainTransactions.from_address} ILIKE ${pattern}
          OR ${onchainTransactions.to_address} ILIKE ${pattern})`,
      );
    }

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

    const opIds = [
      ...new Set(
        rows
          .map((t) => t.treasury_operation_id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      ),
    ];

    const assetByOpId = new Map<string, 'NATIVE' | 'USDT_TRC20'>();
    if (opIds.length > 0) {
      const ops = await this.db
        .select({ operation_id: treasuryOperations.operation_id, asset: treasuryOperations.asset })
        .from(treasuryOperations)
        .where(inArray(treasuryOperations.operation_id, opIds));
      for (const op of ops) {
        assetByOpId.set(op.operation_id, op.asset as 'NATIVE' | 'USDT_TRC20');
      }
    }

    const items = rows.map((tx) => ({
      tx_id: tx.tx_id,
      user_id: tx.user_id,
      linked_wallet_id: tx.linked_wallet_id,
      chain: tx.chain,
      type: tx.type,
      tx_hash: tx.tx_hash,
      from_address: tx.from_address ?? '',
      to_address: tx.to_address,
      amount: tx.amount,
      confirmations: tx.confirmations,
      status: tx.status,
      confirmed_at: tx.confirmed_at,
      credited_currency_id: tx.credited_currency_id,
      credited_amount: tx.credited_amount,
      conversion_rate: tx.conversion_rate,
      treasury_operation_id: tx.treasury_operation_id,
      asset: tx.treasury_operation_id
        ? (assetByOpId.get(tx.treasury_operation_id) ?? 'NATIVE')
        : null,
      created_at: tx.created_at,
    }));

    return { items, total, page, limit };
  }
}
