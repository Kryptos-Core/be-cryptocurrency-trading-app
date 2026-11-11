/**
 * Minimal currency projection required to build synthetic zero-balance wallet
 * rows. Declared structurally so the wallets domain stays free of any
 * dependency on the currencies context or on TypeORM entities.
 */
export type SyntheticWalletSourceCurrency = {
  currency_id: string;
  symbol: string;
  name: string;
};

/**
 * Synthetic zero-balance wallet row used as a fallback when a user has no
 * wallet rows yet (e.g. immediately after db:clean). Provides a stable
 * shape that callers can treat uniformly alongside real wallet rows.
 */
export type SyntheticWalletRow = {
  wallet_id: string;
  user_id: string;
  currency_id: string;
  available: string;
  frozen: string;
  updated_at?: Date;
  currency_symbol: string;
  currency_name: string;
};

/**
 * Port for building synthetic zero-balance wallet rows from a list of
 * tradable currencies. Lives in the wallets domain so that other bounded
 * contexts (e.g. dashboard) can inject it without depending on the
 * wallets application layer directly.
 */
export interface SyntheticWalletRowsPort {
  build(currencies: SyntheticWalletSourceCurrency[]): SyntheticWalletRow[];
}

export const SYNTHETIC_WALLET_ROWS = Symbol('SYNTHETIC_WALLET_ROWS');
