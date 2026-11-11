import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import type { BlockchainChainDbValue } from '@/common/constants/blockchain-chain-db';
import { NotFoundException } from '@/common/exceptions';
import { TransactionWallet } from '@/entities/transaction-wallet.entity';
import type {
  DomainPartial,
  TransactionWalletFilter,
  TransactionWalletRecord,
} from '../../contracts';
import type { TreasuryTransactionWalletRepositoryPort } from '../../domain/ports';

export const TRON_DEPOSIT_UI_CHAINS = ['TRON_MAINNET', 'TRON_NILE', 'TRON_SHASTA'] as const;
export type TronDepositUiChain = (typeof TRON_DEPOSIT_UI_CHAINS)[number];

/** EVM chains that support user deposit addresses via transaction wallets. */
export const EVM_DEPOSIT_UI_CHAINS = [
  'ETH_MAINNET',
  'ETH_SEPOLIA',
  'BSC_MAINNET',
  'BSC_CHAPEL',
  'BASE_MAINNET',
  'BASE_SEPOLIA',
  'ARBITRUM_MAINNET',
  'ARBITRUM_SEPOLIA',
  'OPTIMISM_MAINNET',
  'OPTIMISM_SEPOLIA',
  'POLYGON_MAINNET',
  'POLYGON_AMOY',
  'AVALANCHE_MAINNET',
  'AVALANCHE_FUJI',
  'GNOSIS_MAINNET',
  'GNOSIS_CHIADO',
  'LINEA_MAINNET',
  'LINEA_SEPOLIA',
  'FANTOM_MAINNET',
  'FANTOM_TESTNET',
] as const;
export type EvmDepositUiChain = (typeof EVM_DEPOSIT_UI_CHAINS)[number];

@Injectable()
export class TreasuryTransactionWalletRepository
  implements TreasuryTransactionWalletRepositoryPort
{
  constructor(private readonly dataSource: DataSource) {}

  async countAll(): Promise<number> {
    return this.dataSource.getRepository(TransactionWallet).count();
  }

  async createAndSave(
    partial: DomainPartial<TransactionWalletRecord>,
  ): Promise<TransactionWalletRecord> {
    const repo = this.dataSource.getRepository(TransactionWallet);
    const saved = await repo.save(repo.create(partial as Partial<TransactionWallet>));
    return this.mapEntityToRecord(saved);
  }

  async save(wallet: TransactionWalletRecord): Promise<TransactionWalletRecord> {
    const saved = await this.dataSource
      .getRepository(TransactionWallet)
      .save(wallet as Partial<TransactionWallet>);
    return this.mapEntityToRecord(saved);
  }

  async findByWalletId(walletId: string): Promise<TransactionWalletRecord | null> {
    const row = await this.dataSource.getRepository(TransactionWallet).findOne({
      where: { wallet_id: walletId },
    });
    return row ? this.mapEntityToRecord(row) : null;
  }

  async findManyOrdered(where: TransactionWalletFilter): Promise<TransactionWalletRecord[]> {
    const rows = await this.dataSource.getRepository(TransactionWallet).find({
      where,
      order: { created_at: 'DESC' },
    });
    return rows.map((row) => this.mapEntityToRecord(row));
  }

  async findForDepositConfiguration(): Promise<TransactionWalletRecord[]> {
    const rows = await this.dataSource.getRepository(TransactionWallet).find({
      where: {
        chain: In([...TRON_DEPOSIT_UI_CHAINS, ...EVM_DEPOSIT_UI_CHAINS]),
        purpose: In(['DEPOSIT', 'BOTH']),
      },
      order: {
        is_default_user_deposit: 'DESC',
        default_set_at: 'DESC',
        created_at: 'DESC',
      },
    });
    return rows.map((row) => this.mapEntityToRecord(row));
  }

  async findDefaultUserDepositWallet(
    chain: BlockchainChainDbValue,
  ): Promise<TransactionWalletRecord | null> {
    const row = await this.dataSource.getRepository(TransactionWallet).findOne({
      where: {
        chain,
        is_default_user_deposit: true,
        is_active: true,
        purpose: In(['DEPOSIT', 'BOTH']),
      },
      order: {
        default_set_at: 'DESC',
        created_at: 'DESC',
      },
    });
    return row ? this.mapEntityToRecord(row) : null;
  }

  /**
   * Clears default flag for same chain, then marks `wallet` as default (caller validated business rules).
   */
  async setDefaultUserDepositInTransaction(
    wallet: TransactionWalletRecord,
  ): Promise<TransactionWalletRecord> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(TransactionWallet);
      const fresh = await repo.findOne({ where: { wallet_id: wallet.wallet_id } });
      if (!fresh) {
        throw new NotFoundException('Transaction wallet', wallet.wallet_id);
      }

      await repo.update(
        {
          chain: fresh.chain,
          is_default_user_deposit: true,
        },
        {
          is_default_user_deposit: false,
          default_set_at: null,
        },
      );

      fresh.is_default_user_deposit = true;
      fresh.default_set_at = new Date();
      return this.mapEntityToRecord(await repo.save(fresh));
    });
  }

  async findActiveWithdrawalCandidates(
    chain: BlockchainChainDbValue,
  ): Promise<TransactionWalletRecord[]> {
    const rows = await this.dataSource.getRepository(TransactionWallet).find({
      where: {
        chain,
        is_active: true,
        purpose: In(['WITHDRAWAL', 'BOTH']),
      },
    });
    return rows.map((row) => this.mapEntityToRecord(row));
  }

  async deleteByWalletId(walletId: string): Promise<void> {
    const res = await this.dataSource
      .getRepository(TransactionWallet)
      .delete({ wallet_id: walletId });
    if (!res.affected) {
      throw new NotFoundException('Transaction wallet', walletId);
    }
  }

  private mapEntityToRecord(entity: TransactionWallet): TransactionWalletRecord {
    return {
      wallet_id: entity.wallet_id,
      chain: entity.chain,
      address: entity.address,
      purpose: entity.purpose,
      encrypted_private_key: entity.encrypted_private_key,
      label: entity.label ?? null,
      is_active: entity.is_active,
      is_default_user_deposit: entity.is_default_user_deposit,
      default_set_at: entity.default_set_at ?? null,
      created_at: entity.created_at,
      updated_at: entity.updated_at,
    };
  }
}
