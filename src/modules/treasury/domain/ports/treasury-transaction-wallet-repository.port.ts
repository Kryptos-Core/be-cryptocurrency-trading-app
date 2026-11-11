import type { BlockchainChainDbValue } from '@/common/constants/blockchain-chain-db';
import type {
  DomainPartial,
  TransactionWalletFilter,
  TransactionWalletRecord,
} from '@/modules/treasury/contracts';

/**
 * Port: Treasury transaction wallet repository abstraction.
 */
export interface TreasuryTransactionWalletRepositoryPort {
  countAll(): Promise<number>;
  createAndSave(
    partial: DomainPartial<TransactionWalletRecord>,
  ): Promise<TransactionWalletRecord>;
  save(wallet: TransactionWalletRecord): Promise<TransactionWalletRecord>;
  findByWalletId(walletId: string): Promise<TransactionWalletRecord | null>;
  findManyOrdered(where: TransactionWalletFilter): Promise<TransactionWalletRecord[]>;
  findForDepositConfiguration(): Promise<TransactionWalletRecord[]>;
  findDefaultUserDepositWallet(
    chain: BlockchainChainDbValue,
  ): Promise<TransactionWalletRecord | null>;
  setDefaultUserDepositInTransaction(
    wallet: TransactionWalletRecord,
  ): Promise<TransactionWalletRecord>;
  findActiveWithdrawalCandidates(chain: BlockchainChainDbValue): Promise<TransactionWalletRecord[]>;
  deleteByWalletId(walletId: string): Promise<void>;
}
