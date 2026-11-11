import { mapTradableCurrenciesToSyntheticWalletRows } from '../../application/helpers/synthetic-zero-wallet-rows';
import type {
  SyntheticWalletRow,
  SyntheticWalletRowsPort,
  SyntheticWalletSourceCurrency,
} from '../../domain/ports/synthetic-wallet-rows.port';

/**
 * Concrete adapter implementing `SyntheticWalletRowsPort` for use outside
 * the wallets context (e.g. dashboard). Delegates to the application-layer
 * helper to keep the build logic in one place.
 */
export const SyntheticWalletRowsAdapter: SyntheticWalletRowsPort = {
  build: (currencies: SyntheticWalletSourceCurrency[]): SyntheticWalletRow[] =>
    mapTradableCurrenciesToSyntheticWalletRows(currencies),
};
