import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import type { TransactionContext } from '@/common/types/transaction-context';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { onchainTransactions } from '@/db/schema/blockchain';
import { paymentMethodConfigs } from '@/db/schema/config';
import { fiatDeposits } from '@/db/schema/deposits';
import { resolveExecutor } from '@/db/transaction-context';
import type {
  PaymentConfigTransitioningRow,
  PaymentMethodConfigRecord,
  PaymentMethodConfigSummary,
  PaymentMethodStatus,
  PaymentMethodType,
} from '../contracts';
import type { PaymentConfigRepositoryPort } from '../domain/ports';

type PaymentConfigRow = typeof paymentMethodConfigs.$inferSelect;

@Injectable()
export class PaymentConfigRepository implements PaymentConfigRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async findActive(
    type: PaymentMethodType,
    network: string,
  ): Promise<PaymentMethodConfigRecord | null> {
    const rows = await this.db
      .select()
      .from(paymentMethodConfigs)
      .where(
        and(
          eq(paymentMethodConfigs.type, type),
          eq(paymentMethodConfigs.network, network),
          eq(paymentMethodConfigs.status, 'ACTIVE'),
        ),
      )
      .orderBy(asc(paymentMethodConfigs.sort_order), desc(paymentMethodConfigs.updated_at))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findAll(): Promise<PaymentMethodConfigSummary[]> {
    const rows = await this.db
      .select()
      .from(paymentMethodConfigs)
      .orderBy(
        asc(paymentMethodConfigs.type),
        asc(paymentMethodConfigs.network),
        asc(paymentMethodConfigs.sort_order),
        desc(paymentMethodConfigs.updated_at),
      );
    return rows.map((row) => {
      const { encrypted_config: _encrypted, ...summary } = this.mapRowToRecord(row);
      return summary;
    });
  }

  async findById(id: string | number): Promise<PaymentMethodConfigRecord | null> {
    const rows = await this.db
      .select()
      .from(paymentMethodConfigs)
      .where(eq(paymentMethodConfigs.config_id, String(id)))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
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
      const rows = await this.db
        .update(paymentMethodConfigs)
        .set({
          display_name: displayName,
          encrypted_config: encryptedConfig,
          grace_period_minutes: gracePeriodMinutes,
          sort_order: sortOrder,
          updated_by: userId,
          config_version: sql`${paymentMethodConfigs.config_version} + 1`,
          updated_at: new Date(),
        })
        .where(eq(paymentMethodConfigs.config_id, configId))
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Failed to update payment method config');
      return this.mapRowToRecord(row);
    }

    const rows = await this.db
      .insert(paymentMethodConfigs)
      .values({
        config_id: configId,
        type,
        network,
        display_name: displayName,
        encrypted_config: encryptedConfig,
        config_version: 1,
        status: 'INACTIVE',
        grace_period_minutes: gracePeriodMinutes,
        sort_order: sortOrder,
        created_by: userId,
        updated_by: userId,
      })
      .returning();
    const row = rows[0];
    if (!row) throw new Error('Failed to create payment method config');
    return this.mapRowToRecord(row);
  }

  async setStatus(
    configId: string,
    status: PaymentMethodStatus,
    userId: string,
    ctx?: TransactionContext,
  ): Promise<PaymentMethodConfigRecord> {
    const exec = resolveExecutor(this.db, ctx);
    const rows = await exec
      .update(paymentMethodConfigs)
      .set({
        status,
        updated_by: userId,
        transition_started_at:
          status === 'TRANSITIONING'
            ? new Date()
            : sql`${paymentMethodConfigs.transition_started_at}`,
        activated_at: status === 'ACTIVE' ? new Date() : sql`${paymentMethodConfigs.activated_at}`,
        config_version: sql`${paymentMethodConfigs.config_version} + 1`,
        updated_at: new Date(),
      })
      .where(eq(paymentMethodConfigs.config_id, configId))
      .returning();
    const row = rows[0];
    if (!row) throw new Error(`Payment method config not found: ${configId}`);
    return this.mapRowToRecord(row);
  }

  async findTransitioningPastGrace(): Promise<PaymentConfigTransitioningRow[]> {
    const rows = await this.db
      .select({
        config_id: paymentMethodConfigs.config_id,
        type: paymentMethodConfigs.type,
        network: paymentMethodConfigs.network,
        updated_by: paymentMethodConfigs.updated_by,
      })
      .from(paymentMethodConfigs)
      .where(
        and(
          eq(paymentMethodConfigs.status, 'TRANSITIONING'),
          sql`${paymentMethodConfigs.transition_started_at} IS NOT NULL`,
          sql`EXTRACT(EPOCH FROM (NOW() - ${paymentMethodConfigs.transition_started_at})) / 60 >= ${paymentMethodConfigs.grace_period_minutes}`,
        ),
      );
    return rows;
  }

  async countPendingTransactions(): Promise<number> {
    const [onchainRow] = await this.db
      .select({ cnt: count() })
      .from(onchainTransactions)
      .where(inArray(onchainTransactions.status, ['PENDING', 'CONFIRMING']));
    const [fiatRow] = await this.db
      .select({ cnt: count() })
      .from(fiatDeposits)
      .where(eq(fiatDeposits.status, 'PENDING'));
    return (onchainRow?.cnt ?? 0) + (fiatRow?.cnt ?? 0);
  }

  private mapRowToRecord(row: PaymentConfigRow): PaymentMethodConfigRecord {
    return {
      config_id: row.config_id,
      type: row.type,
      network: row.network,
      display_name: row.display_name,
      encrypted_config: row.encrypted_config,
      config_version: row.config_version,
      status: row.status,
      grace_period_minutes: row.grace_period_minutes,
      transition_started_at: row.transition_started_at ?? null,
      activated_at: row.activated_at ?? null,
      sort_order: row.sort_order,
      created_by: row.created_by,
      updated_by: row.updated_by,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }
}
