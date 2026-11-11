/**
 * Pure domain record types for the markets bounded context.
 *
 * These replace the TypeORM `MarketPair` / `Trade` entities inside
 * `domain/ports/*` so the domain stays framework-free (see
 * `.dependency-cruiser.cjs` rules `no-domain-import-typeorm-entities` and
 * `no-typeorm-entity-import-in-application-or-controllers`).
 */

export type MarketPairStatus = 'ACTIVE' | 'INACTIVE';

export interface CurrencySummaryRecord {
  currency_id: string;
  symbol: string;
  name: string;
}

export interface MarketPairRecord {
  pair_id: string;
  symbol: string;
  base_currency_id: string;
  quote_currency_id: string;
  status: MarketPairStatus;
  amount_scale: number;
  price_scale: number;
  min_order_amount: string;
  maker_fee_rate: string;
  taker_fee_rate: string;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
  base_currency?: CurrencySummaryRecord;
  quote_currency?: CurrencySummaryRecord;
}

/** Mutable subset accepted by create/update operations. */
export interface MarketPairInput {
  pair_id?: string;
  base_currency_id?: string;
  quote_currency_id?: string;
  symbol?: string;
  price_scale?: number;
  amount_scale?: number;
  min_order_amount?: string;
  maker_fee_rate?: string;
  taker_fee_rate?: string;
  is_active?: boolean;
}

export interface TradeRecord {
  trade_id: string;
  pair_id: string;
  taker_order_id: string;
  maker_order_id: string;
  price: string;
  amount: string;
  taker_fee: string;
  maker_fee: string;
  fee_currency_id: string;
  created_at: Date;
  taker_side: 'BUY' | 'SELL';
}
