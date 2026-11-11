import type { TransactionContext } from '@/common/types/transaction-context';
import type {
  WalletLedgerDirection,
  WalletLedgerRecord,
  WalletLedgerRefType,
} from '@/modules/wallets/contracts';

export interface LedgerEntryInput {
  userId: string;
  currencyId: string;
  refType: string;
  refId: number | string;
  direction: WalletLedgerDirection;
  amount: string;
  balanceAfter: string;
}

/**
 * Port: Wallet Ledger Repository
 * Domain-level abstraction for wallet ledger persistence.
 */
export interface WalletLedgerRepositoryPort {
  createEntry(entry: LedgerEntryInput, ctx?: TransactionContext): Promise<WalletLedgerRecord>;

  createDoubleEntry(
    base: Omit<LedgerEntryInput, 'direction'>,
    ctx?: TransactionContext,
  ): Promise<[WalletLedgerRecord, WalletLedgerRecord]>;

  findRecentByUserAndCurrency(
    userId: string,
    currencyId: string,
    limit: number,
  ): Promise<
    Array<{
      ref_type: WalletLedgerRefType;
      ref_id: number;
      direction: WalletLedgerDirection;
      amount: string;
      created_at: Date;
    }>
  >;
}

export const WALLET_LEDGER_REPOSITORY = Symbol('WALLET_LEDGER_REPOSITORY');
