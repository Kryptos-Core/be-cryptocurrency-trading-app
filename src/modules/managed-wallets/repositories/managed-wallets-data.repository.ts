import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, max, sql } from 'drizzle-orm';
import { newUuid } from '@/common/utils/uuid.util';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { onchainTransactions } from '@/db/schema/blockchain';
import { currencyNetworks } from '@/db/schema/currencies';
import { appSettings } from '@/db/schema/users';
import type { ChainDbValue } from '@/db/schema/chain-values';
import type {
  BlockchainOnchainTransactionRecord,
  BlockchainOnchainTransactionWriteInput,
} from '@/modules/blockchain';

export type DepositNetworkAggregateRow = {
  network_code: string;
  deposit_enabled: number | string;
  min_confirmations: number | string;
};

/**
 * Managed-wallets persistence (app settings, on-chain tx list, currency_network aggregates).
 * Keeps `DataSource` usage out of ManagedWalletsService.
 * @see docs/DATA_ACCESS_PATTERNS.md
 */
@Injectable()
export class ManagedWalletsDataRepository {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async listOnchainTransactionsForAddress(
    chain: string,
    address: string,
    limit: number,
  ): Promise<BlockchainOnchainTransactionRecord[]> {
    const rows = await this.db
      .select()
      .from(onchainTransactions)
      .where(
        and(
          eq(onchainTransactions.chain, chain as ChainDbValue),
          sql`(${onchainTransactions.from_address} = ${address} OR ${onchainTransactions.to_address} = ${address})`,
        ),
      )
      .orderBy(desc(onchainTransactions.created_at))
      .limit(limit);
    return rows as unknown as BlockchainOnchainTransactionRecord[];
  }

  async saveOnchainTransaction(row: BlockchainOnchainTransactionWriteInput): Promise<void> {
    await this.db
      .insert(onchainTransactions)
      .values({
        tx_id: row.tx_id ?? newUuid(),
        user_id: row.user_id ?? null,
        linked_wallet_id: row.linked_wallet_id ?? null,
        treasury_operation_id: row.treasury_operation_id ?? null,
        chain: (row.chain ?? '') as ChainDbValue,
        type: row.type as (typeof onchainTransactions.type.enumValues)[number],
        asset: (row.asset ?? 'NATIVE') as (typeof onchainTransactions.asset.enumValues)[number],
        tx_hash: row.tx_hash ?? null,
        log_index: row.log_index ?? 0,
        from_address: row.from_address ?? null,
        to_address: row.to_address ?? '',
        amount: row.amount ?? '0',
        confirmations: row.confirmations ?? 0,
        status: row.status as (typeof onchainTransactions.status.enumValues)[number],
        confirmed_at: row.confirmed_at ?? null,
        credited_currency_id: row.credited_currency_id ?? null,
        credited_amount: row.credited_amount ?? null,
        conversion_rate: row.conversion_rate ?? null,
      })
      .onConflictDoNothing({
        target: [
          onchainTransactions.chain,
          onchainTransactions.tx_hash,
          onchainTransactions.log_index,
        ],
      });
  }

  async upsertAppSettingKeyValue(k: string, v: string): Promise<void> {
    await this.db
      .insert(appSettings)
      .values({ k, v })
      .onConflictDoUpdate({
        target: appSettings.k,
        set: { v, updated_at: new Date() },
      });
  }

  async findAppSettingValueByKey(k: string): Promise<string | null> {
    const rows = await this.db
      .select({ v: appSettings.v })
      .from(appSettings)
      .where(eq(appSettings.k, k))
      .limit(1);
    return rows[0]?.v ?? null;
  }

  async aggregateDepositFlagsByNetworkCodes(
    codes: string[],
  ): Promise<Map<string, { deposit_enabled: boolean; min_confirmations: number }>> {
    if (codes.length === 0) {
      return new Map();
    }

    const rows = await this.db
      .select({
        network_code: currencyNetworks.network_code,
        deposit_enabled: max(
          sql`CASE WHEN ${currencyNetworks.deposit_enabled} THEN 1 ELSE 0 END`,
        ),
        min_confirmations: max(currencyNetworks.min_confirmations),
      })
      .from(currencyNetworks)
      .where(inArray(currencyNetworks.network_code, codes))
      .groupBy(currencyNetworks.network_code);

    return new Map(
      rows.map((row) => [
        row.network_code,
        {
          deposit_enabled: Number(row.deposit_enabled) === 1,
          min_confirmations: Number(row.min_confirmations) || 12,
        },
      ]),
    );
  }
}
