/**
 * Domain contracts for the matching context.
 *
 * Pure TypeScript shapes — the domain layer MUST NOT depend on TypeORM entities
 * (`@/entities/trade-audit-log.entity`). Infrastructure maps
 * entity → record at the repository boundary.
 */

export interface TradeAuditLogRecord {
  trade_id: string;
  pair_id: string;
  maker_order_id: string;
  taker_order_id: string;
  price: string;
  amount: string;
  taker_fee: string;
  maker_fee: string;
  fee_currency_id: string;
  logged_at: Date;
}

export type TradeAuditLogInput = Partial<TradeAuditLogRecord>;
