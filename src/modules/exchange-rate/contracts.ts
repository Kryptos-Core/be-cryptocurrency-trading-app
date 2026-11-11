/**
 * Domain contracts for the exchange-rate context.
 *
 * Pure TypeScript shapes — the domain layer MUST NOT depend on TypeORM entities
 * (`@/entities/exchange-rate-audit-log.entity`). Infrastructure maps
 * entity → record at the repository boundary.
 */

export interface ExchangeRateAuditRecord {
  audit_id: string;
  changed_by: string;
  action: string;
  previous_rate: string;
  new_rate: string;
  previous_spread_bps: string;
  new_spread_bps: string;
  market_rate: string;
  source: string;
  reason: string | null;
  created_at: Date;
}

export type ExchangeRateAuditInput = Partial<Omit<ExchangeRateAuditRecord, 'audit_id' | 'created_at'>> & {
  audit_id?: string;
  created_at?: Date;
};
