import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { TransactionContext } from '@/common/types/transaction-context';
import type {
  PaymentConfigTransitioningRow,
  PaymentMethodConfigRecord,
  PaymentMethodConfigSummary,
  PaymentMethodStatus,
  PaymentMethodType,
} from '../contracts';
import type { PaymentConfigRepositoryPort } from '../domain/ports';

@Injectable()
export class PaymentConfigRepository implements PaymentConfigRepositoryPort {
  constructor(private readonly dataSource: DataSource) {}

  async findActive(
    type: PaymentMethodType,
    network: string,
  ): Promise<PaymentMethodConfigRecord | null> {
    const rows = await this.dataSource.query(
      `SELECT *
       FROM payment_method_configs
       WHERE type = $1 AND network = $2 AND status = 'ACTIVE'
       ORDER BY sort_order ASC, updated_at DESC
       LIMIT 1`,
      [type, network],
    );
    const row = rows?.[0];
    return row ? this.mapRowToRecord(row) : null;
  }

  async findAll(): Promise<PaymentMethodConfigSummary[]> {
    const rows = await this.dataSource.query(
      `SELECT config_id, type, network, display_name, config_version, status,
              grace_period_minutes, transition_started_at, activated_at,
              sort_order, created_by, updated_by, created_at, updated_at
       FROM payment_method_configs
       ORDER BY type ASC, network ASC, sort_order ASC, updated_at DESC`,
    );
    return (rows ?? []).map((row: Record<string, unknown>) => {
      const { encrypted_config: _encrypted, ...summary } = this.mapRowToRecord(row);
      return summary;
    });
  }

  async findById(id: string | number): Promise<PaymentMethodConfigRecord | null> {
    const rows = await this.dataSource.query(
      `SELECT *
       FROM payment_method_configs
       WHERE config_id = $1
       LIMIT 1`,
      [id],
    );
    const row = rows?.[0];
    return row ? this.mapRowToRecord(row) : null;
  }

  async upsert(
    configId: string,
    type: PaymentMethodType,
    network: string,
    displayName: string,
    encryptedConfig: string,
    gracePeriodMinutes: number,
    sortOrder: number,
    userId: string,
  ): Promise<PaymentMethodConfigRecord> {
    const existing = await this.findById(configId);
    if (existing) {
      const rows = await this.dataSource.query(
        `UPDATE payment_method_configs
         SET display_name = $2,
             encrypted_config = $3,
             grace_period_minutes = $4,
             sort_order = $5,
             updated_by = $6,
             config_version = config_version + 1,
             updated_at = NOW()
         WHERE config_id = $1
         RETURNING *`,
        [configId, displayName, encryptedConfig, gracePeriodMinutes, sortOrder, userId],
      );
      return this.mapRowToRecord(rows[0]);
    }

    const rows = await this.dataSource.query(
      `INSERT INTO payment_method_configs (
         config_id, type, network, display_name, encrypted_config, config_version,
         status, grace_period_minutes, transition_started_at, activated_at,
         sort_order, created_by, updated_by, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5, 1,
         'INACTIVE', $6, NULL, NULL,
         $7, $8, $8, NOW(), NOW()
       )
       RETURNING *`,
      [
        configId,
        type,
        network,
        displayName,
        encryptedConfig,
        gracePeriodMinutes,
        sortOrder,
        userId,
      ],
    );
    return this.mapRowToRecord(rows[0]);
  }

  async setStatus(
    configId: string,
    status: PaymentMethodStatus,
    userId: string,
    ctx?: TransactionContext,
  ): Promise<PaymentMethodConfigRecord> {
    const exec = (ctx as EntityManager | undefined) ?? this.dataSource.manager;
    const rows = await exec.query(
      `UPDATE payment_method_configs
       SET status = $2,
           updated_by = $3,
           transition_started_at = CASE WHEN $2 = 'TRANSITIONING' THEN NOW() ELSE transition_started_at END,
           activated_at = CASE WHEN $2 = 'ACTIVE' THEN NOW() ELSE activated_at END,
           config_version = config_version + 1,
           updated_at = NOW()
       WHERE config_id = $1
       RETURNING *`,
      [configId, status, userId],
    );
    return this.mapRowToRecord(rows[0]);
  }

  async findTransitioningPastGrace(): Promise<PaymentConfigTransitioningRow[]> {
    const rows = await this.dataSource.query(
      `SELECT config_id, type, network, updated_by
       FROM payment_method_configs
       WHERE status = 'TRANSITIONING'
         AND transition_started_at IS NOT NULL
         AND EXTRACT(EPOCH FROM (NOW() - transition_started_at)) / 60 >= grace_period_minutes`,
    );
    return (rows ?? []) as PaymentConfigTransitioningRow[];
  }

  async countPendingTransactions(): Promise<number> {
    const [onchainRow] = await this.dataSource.query<[{ cnt: string }]>(
      `SELECT COUNT(*)::text AS cnt FROM onchain_transactions WHERE status IN ('PENDING','CONFIRMING')`,
    );
    const [fiatRow] = await this.dataSource.query<[{ cnt: string }]>(
      `SELECT COUNT(*)::text AS cnt FROM fiat_deposits WHERE status = 'PENDING'`,
    );
    return Number(onchainRow.cnt) + Number(fiatRow.cnt);
  }

  private mapRowToRecord(row: Record<string, unknown>): PaymentMethodConfigRecord {
    return {
      config_id: String(row.config_id ?? ''),
      type: row.type as PaymentMethodType,
      network: String(row.network ?? ''),
      display_name: String(row.display_name ?? ''),
      encrypted_config: String(row.encrypted_config ?? ''),
      config_version: Number(row.config_version ?? 1),
      status: row.status as PaymentMethodStatus,
      grace_period_minutes: Number(row.grace_period_minutes ?? 0),
      transition_started_at: (row.transition_started_at as Date | null) ?? null,
      activated_at: (row.activated_at as Date | null) ?? null,
      sort_order: Number(row.sort_order ?? 0),
      created_by: String(row.created_by ?? ''),
      updated_by: String(row.updated_by ?? ''),
      created_at: row.created_at as Date,
      updated_at: row.updated_at as Date,
    };
  }
}
