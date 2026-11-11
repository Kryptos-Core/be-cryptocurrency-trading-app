import { Inject, Injectable } from '@nestjs/common';
import { desc } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { exchangeRateAuditLogs } from '@/db/schema/config';
import type {
  ExchangeRateAuditInput,
  ExchangeRateAuditRecord,
} from '../../contracts';
import type { ExchangeRateAuditRepositoryPort } from '../../domain/ports/exchange-rate-audit-repository.port';

type AuditRow = typeof exchangeRateAuditLogs.$inferSelect;

@Injectable()
export class ExchangeRateAuditRepositoryImpl implements ExchangeRateAuditRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async save(audit: ExchangeRateAuditInput): Promise<ExchangeRateAuditRecord> {
    if (
      audit.changed_by === undefined ||
      audit.action === undefined ||
      audit.previous_rate === undefined ||
      audit.new_rate === undefined ||
      audit.previous_spread_bps === undefined ||
      audit.new_spread_bps === undefined ||
      audit.market_rate === undefined ||
      audit.source === undefined
    ) {
      throw new Error('Exchange rate audit is missing required fields');
    }

    const values: typeof exchangeRateAuditLogs.$inferInsert = {
      audit_id: audit.audit_id ?? uuidv7(),
      changed_by: audit.changed_by,
      action: audit.action,
      previous_rate: audit.previous_rate,
      new_rate: audit.new_rate,
      previous_spread_bps: Number(audit.previous_spread_bps),
      new_spread_bps: Number(audit.new_spread_bps),
      market_rate: audit.market_rate,
      source: audit.source,
      reason: audit.reason ?? null,
    };

    const rows = await this.db.insert(exchangeRateAuditLogs).values(values).returning();
    const row = rows[0];
    if (!row) throw new Error('Failed to save exchange rate audit');
    return this.mapRowToRecord(row);
  }

  async findLatest(limit: number): Promise<ExchangeRateAuditRecord[]> {
    const rows = await this.db
      .select()
      .from(exchangeRateAuditLogs)
      .orderBy(desc(exchangeRateAuditLogs.created_at))
      .limit(limit);
    return rows.map((row) => this.mapRowToRecord(row));
  }

  private mapRowToRecord(row: AuditRow): ExchangeRateAuditRecord {
    return {
      audit_id: row.audit_id,
      changed_by: row.changed_by,
      action: row.action,
      previous_rate: row.previous_rate,
      new_rate: row.new_rate,
      previous_spread_bps: String(row.previous_spread_bps),
      new_spread_bps: String(row.new_spread_bps),
      market_rate: row.market_rate,
      source: row.source,
      reason: row.reason ?? null,
      created_at: row.created_at,
    };
  }
}
