import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { treasuryE2eConfigs } from '@/db/schema/treasury';
import type {
  TreasuryE2EConfigEnvironment,
  TreasuryE2EConfigRecord,
  TreasuryE2EConfigStatus,
  TreasuryE2EConfigSummary,
  TreasuryE2EConfigUpsertPayload,
} from '../contracts';
import type { TreasuryE2EConfigRepositoryPort } from '../domain/ports';

type TreasuryE2EConfigRow = typeof treasuryE2eConfigs.$inferSelect;

@Injectable()
export class TreasuryE2EConfigRepository implements TreasuryE2EConfigRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async findAll(): Promise<TreasuryE2EConfigSummary[]> {
    const rows = await this.db
      .select()
      .from(treasuryE2eConfigs)
      .orderBy(
        asc(treasuryE2eConfigs.environment),
        asc(treasuryE2eConfigs.status),
        desc(treasuryE2eConfigs.updated_at),
      );
    return rows.map((row) => {
      const { encrypted_secrets: _secrets, ...summary } = this.mapRowToRecord(row);
      return summary;
    });
  }

  async findById(id: string | number): Promise<TreasuryE2EConfigRecord | null> {
    const rows = await this.db
      .select()
      .from(treasuryE2eConfigs)
      .where(eq(treasuryE2eConfigs.treasury_e2e_config_id, String(id)))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findActiveByEnvironment(
    environment: string,
  ): Promise<TreasuryE2EConfigRecord | null> {
    const rows = await this.db
      .select()
      .from(treasuryE2eConfigs)
      .where(
        and(
          eq(treasuryE2eConfigs.environment, environment),
          eq(treasuryE2eConfigs.status, 'ACTIVE'),
        ),
      )
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async upsert(payload: TreasuryE2EConfigUpsertPayload): Promise<TreasuryE2EConfigRecord> {
    const existing = await this.findById(payload.configId);
    const values = {
      environment: payload.environment,
      display_name: payload.displayName,
      api_base_url: payload.apiBaseUrl,
      chain: payload.chain as TreasuryE2EConfigRow['chain'],
      linked_wallet_id: payload.linkedWalletId,
      withdraw_amount_auto: payload.withdrawAmountAuto,
      withdraw_amount_manual: payload.withdrawAmountManual,
      deposit_tx_hash: payload.depositTxHash,
      deposit_amount: payload.depositAmount,
      allow_skip: payload.allowSkip,
      health_fail_on_critical: payload.healthFailOnCritical,
      stale_manual_minutes: payload.staleManualMinutes,
      stale_confirming_minutes: payload.staleConfirmingMinutes,
      failed_withdrawals_24h: payload.failedWithdrawals24h,
      reconcile_pair_limit: payload.reconcilePairLimit,
      reconciliation_threshold: payload.reconciliationThreshold,
      encrypted_secrets: payload.encryptedSecrets,
      trader_user_id: payload.traderUserId,
      risk_user_id: payload.riskUserId,
      updated_by: payload.userId,
    };

    if (existing) {
      const rows = await this.db
        .update(treasuryE2eConfigs)
        .set({
          ...values,
          config_version: sql`${treasuryE2eConfigs.config_version} + 1`,
          updated_at: new Date(),
        })
        .where(eq(treasuryE2eConfigs.treasury_e2e_config_id, payload.configId))
        .returning();
      const row = rows[0];
      if (!row) throw new Error(`Treasury E2E config not found: ${payload.configId}`);
      return this.mapRowToRecord(row);
    }

    const rows = await this.db
      .insert(treasuryE2eConfigs)
      .values({
        ...values,
        treasury_e2e_config_id: payload.configId,
        config_version: 1,
        status: 'INACTIVE',
        created_by: payload.userId,
      })
      .returning();
    const row = rows[0];
    if (!row) throw new Error('Failed to create treasury E2E config');
    return this.mapRowToRecord(row);
  }

  async activate(
    configId: string,
    environment: string,
    userId: string,
  ): Promise<TreasuryE2EConfigRecord> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(treasuryE2eConfigs)
        .set({ status: 'INACTIVE', updated_by: userId, updated_at: new Date() })
        .where(
          and(
            eq(treasuryE2eConfigs.environment, environment),
            eq(treasuryE2eConfigs.status, 'ACTIVE'),
          ),
        );

      await tx
        .update(treasuryE2eConfigs)
        .set({
          status: 'ACTIVE',
          activated_at: new Date(),
          updated_by: userId,
          updated_at: new Date(),
          config_version: sql`${treasuryE2eConfigs.config_version} + 1`,
        })
        .where(eq(treasuryE2eConfigs.treasury_e2e_config_id, configId));
    });

    const updated = await this.findById(configId);
    if (!updated) throw new Error(`Treasury E2E config not found after activate: ${configId}`);
    return updated;
  }

  async deactivate(configId: string, userId: string): Promise<TreasuryE2EConfigRecord> {
    const rows = await this.db
      .update(treasuryE2eConfigs)
      .set({
        status: 'INACTIVE',
        updated_by: userId,
        updated_at: new Date(),
        config_version: sql`${treasuryE2eConfigs.config_version} + 1`,
      })
      .where(eq(treasuryE2eConfigs.treasury_e2e_config_id, configId))
      .returning();
    const row = rows[0];
    if (!row) throw new Error(`Treasury E2E config not found: ${configId}`);
    return this.mapRowToRecord(row);
  }

  async archive(configId: string, userId: string): Promise<TreasuryE2EConfigRecord> {
    const rows = await this.db
      .update(treasuryE2eConfigs)
      .set({
        status: 'ARCHIVED',
        archived_at: new Date(),
        updated_by: userId,
        updated_at: new Date(),
        config_version: sql`${treasuryE2eConfigs.config_version} + 1`,
      })
      .where(eq(treasuryE2eConfigs.treasury_e2e_config_id, configId))
      .returning();
    const row = rows[0];
    if (!row) throw new Error(`Treasury E2E config not found: ${configId}`);
    return this.mapRowToRecord(row);
  }

  private mapRowToRecord(row: TreasuryE2EConfigRow): TreasuryE2EConfigRecord {
    return {
      treasury_e2e_config_id: row.treasury_e2e_config_id,
      environment: row.environment as TreasuryE2EConfigEnvironment,
      display_name: row.display_name,
      api_base_url: row.api_base_url,
      chain: row.chain,
      linked_wallet_id: row.linked_wallet_id ?? null,
      withdraw_amount_auto: row.withdraw_amount_auto,
      withdraw_amount_manual: row.withdraw_amount_manual,
      deposit_tx_hash: row.deposit_tx_hash ?? null,
      deposit_amount: row.deposit_amount ?? null,
      allow_skip: row.allow_skip,
      health_fail_on_critical: row.health_fail_on_critical,
      stale_manual_minutes: row.stale_manual_minutes,
      stale_confirming_minutes: row.stale_confirming_minutes,
      failed_withdrawals_24h: row.failed_withdrawals_24h,
      reconcile_pair_limit: row.reconcile_pair_limit,
      reconciliation_threshold: row.reconciliation_threshold,
      encrypted_secrets: row.encrypted_secrets ?? null,
      trader_user_id: row.trader_user_id ?? null,
      risk_user_id: row.risk_user_id ?? null,
      config_version: row.config_version,
      status: row.status as TreasuryE2EConfigStatus,
      created_by: row.created_by,
      updated_by: row.updated_by,
      created_at: row.created_at,
      updated_at: row.updated_at,
      activated_at: row.activated_at ?? null,
      archived_at: row.archived_at ?? null,
    };
  }
}
