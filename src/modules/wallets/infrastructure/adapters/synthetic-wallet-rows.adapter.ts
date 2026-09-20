import type { Currency } from '@/entities/currency.entity';
import type {
  SyntheticWalletRow,
  SyntheticWalletRowsPort,
} from '../../domain/ports/synthetic-wallet-rows.port';
import { mapTradableCurrenciesToSyntheticWalletRows } from '../../application/helpers/synthetic-zero-wallet-rows';

/**
 * Concrete adapter implementing `SyntheticWalletRowsPort` for use outside
 * the wallets context (e.g. dashboard). Delegates to the application-layer
 * helper to keep the build logic in one place.
 */
export const SyntheticWalletRowsAdapter: SyntheticWalletRowsPort = {
  build: (currencies: Currency[]): SyntheticWalletRow[] =>
    mapTradableCurrenciesToSyntheticWalletRows(currencies),
};
