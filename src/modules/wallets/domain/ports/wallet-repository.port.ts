import type { TransactionContext } from '@/common/types/transaction-context';
import type { WalletRecord, WalletWithCurrencyRecord } from '@/modules/wallets/contracts';

/**
 * Port: Wallet Repository
 * Domain-level abstraction for wallet persistence.
 * Infrastructure layer provides the concrete implementation.
 */
export interface WalletRepositoryPort {
  findByUser(userId: string, includeZero: boolean): Promise<WalletWithCurrencyRecord[]>;

  findByUserCurrency(
    userId: string,
    currencyId: string,
    ctx?: TransactionContext,
  ): Promise<WalletRecord | null>;

  getOrCreateForUpdate(
    userId: string,
    currencyId: string,
    ctx: TransactionContext,
  ): Promise<WalletRecord>;

  applyBalanceDelta(
    walletId: string,
    deltaAvailable: string,
    deltaFrozen: string,
    ctx: TransactionContext,
  ): Promise<WalletRecord>;

  findWalletPairs(limit: number): Promise<Array<{ userId: string; currencyId: string }>>;

  transaction<R>(fn: (ctx: TransactionContext) => Promise<R>): Promise<R>;
}

export const WALLET_REPOSITORY = Symbol('WALLET_REPOSITORY');
