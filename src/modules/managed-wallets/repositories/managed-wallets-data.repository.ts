import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppSetting } from '@/entities/app-setting.entity';
import { CurrencyNetwork } from '@/entities/currency-network.entity';
import { newUuid } from '@/common/utils/uuid.util';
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
  constructor(private readonly dataSource: DataSource) {}

  async listOnchainTransactionsForAddress(
    chain: string,
    address: string,
    limit: number,
  ): Promise<BlockchainOnchainTransactionRecord[]> {
    const rows = await this.dataSource.query(
      `SELECT tx_id, user_id, linked_wallet_id, chain, type, asset, tx_hash, log_index,
              from_address, to_address, amount, confirmations, status, confirmed_at,
              credited_currency_id, credited_amount, conversion_rate, treasury_operation_id, created_at
         FROM onchain_transactions
        WHERE chain = $1
          AND (from_address = $2 OR to_address = $2)
        ORDER BY created_at DESC
        LIMIT $3`,
      [chain, address, limit],
    );
    return (rows ?? []) as BlockchainOnchainTransactionRecord[];
  }

  async saveOnchainTransaction(row: BlockchainOnchainTransactionWriteInput): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO onchain_transactions (
         tx_id, user_id, linked_wallet_id, treasury_operation_id, chain, type, asset,
         tx_hash, log_index, from_address, to_address, amount, confirmations, status,
         confirmed_at, credited_currency_id, credited_amount, conversion_rate
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
       ON CONFLICT (chain, tx_hash, log_index) DO NOTHING`,
      [
        row.tx_id ?? newUuid(),
        row.user_id ?? null,
        row.linked_wallet_id ?? null,
        row.treasury_operation_id ?? null,
        row.chain ?? '',
        row.type ?? '',
        row.asset ?? 'NATIVE',
        row.tx_hash ?? null,
        row.log_index ?? 0,
        row.from_address ?? null,
        row.to_address ?? '',
        row.amount ?? '0',
        row.confirmations ?? 0,
        row.status ?? 'PENDING',
        row.confirmed_at ?? null,
        row.credited_currency_id ?? null,
        row.credited_amount ?? null,
        row.conversion_rate ?? null,
      ],
    );
  }

  async upsertAppSettingKeyValue(k: string, v: string): Promise<void> {
    await this.dataSource.getRepository(AppSetting).save({ k, v });
  }

  async findAppSettingValueByKey(k: string): Promise<string | null> {
    const row = await this.dataSource.getRepository(AppSetting).findOne({ where: { k } });
    return row?.v ?? null;
  }

  async aggregateDepositFlagsByNetworkCodes(
    codes: string[],
  ): Promise<Map<string, { deposit_enabled: boolean; min_confirmations: number }>> {
    if (codes.length === 0) {
      return new Map();
    }
    const rows = await this.dataSource
      .getRepository(CurrencyNetwork)
      .createQueryBuilder('network')
      .select('network.network_code', 'network_code')
      .addSelect('MAX(CASE WHEN network.deposit_enabled THEN 1 ELSE 0 END)', 'deposit_enabled')
      .addSelect('MAX(network.min_confirmations)', 'min_confirmations')
      .where('network.network_code IN (:...codes)', { codes })
      .groupBy('network.network_code')
      .getRawMany<DepositNetworkAggregateRow>();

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
