/**
 * Domain contracts for the currencies context.
 *
 * Pure TypeScript shapes — the domain layer MUST NOT depend on TypeORM entities
 * (`@/entities/currency.entity`). Infrastructure maps entity → record at the
 * repository boundary.
 */

export interface CurrencyRecord {
  currency_id: string;
  symbol: string;
  name: string;
  precision_scale: number;
  min_withdraw: string;
  is_tradable: boolean;
  is_active: boolean;
}

/** Optional market-ticker fields attached at runtime for display purposes. */
export interface CurrencyWithMarketData extends CurrencyRecord {
  lastPrice?: string;
  priceChangePercent24h?: string;
  volume24h?: string;
}

export type CurrencyCreateInput = Partial<CurrencyRecord>;
export type CurrencyUpdateInput = Partial<CurrencyRecord>;

export interface CurrencyPage {
  data: CurrencyRecord[];
  total: number;
  page: number;
  limit: number;
}

export interface CurrencySearchPage {
  currencies: CurrencyRecord[];
  total: number;
  page: number;
  limit: number;
}

/** Flattened page shape returned by the currencies list endpoints. */
export interface CurrenciesPage {
  currencies: CurrencyRecord[];
  total: number;
  page: number;
  limit: number;
}
