import { Injectable } from '@nestjs/common';
import type { BlockchainChainDbValue } from '@/common/constants/blockchain-chain-db';
import type { TransactionWalletRecord } from '@/modules/treasury';
import type { ListTreasuryWalletsDto } from '../../dto';
import {
  TransactionWalletService,
} from '../../transaction-wallet.service';
import type {
  TreasuryOnChainBalances,
  TreasuryWalletWithBalance,
} from '../../transaction-wallet.service';


@Injectable()
export class GetTransactionWalletQuery {
  constructor(private readonly service: TransactionWalletService) {}

  async listWallets(filter: ListTreasuryWalletsDto): Promise<TreasuryWalletWithBalance[]> {
    return this.service.listWallets(filter);
  }

  async getBalanceCached(
    chain: BlockchainChainDbValue,
    address: string,
  ): Promise<TreasuryOnChainBalances> {
    return this.service.getBalanceCached(chain, address);
  }

  async getWalletById(walletId: string): Promise<TransactionWalletRecord> {
    return this.service.getWalletById(walletId);
  }

  async getWalletDetail(
    walletId: string,
  ): Promise<
    TransactionWalletRecord & { balance: string; symbol: string; usdtTrc20Balance?: string }
  > {
    return this.service.getWalletDetail(walletId);
  }

  async getBalanceByAddress(
    chain: BlockchainChainDbValue,
    address: string,
  ): Promise<TreasuryOnChainBalances> {
    return this.service.getBalanceByAddress(chain, address);
  }

  async getMainWalletAddress(chain: BlockchainChainDbValue): Promise<string> {
    return this.service.getMainWalletAddress(chain);
  }

  async resolveMainWalletPrivateKey(chain: BlockchainChainDbValue): Promise<string> {
    return this.service.resolveMainWalletPrivateKey(chain);
  }

  async listWalletsForDepositConfiguration(): Promise<TransactionWalletRecord[]> {
    return this.service.listWalletsForDepositConfiguration();
  }

  async getDefaultUserDepositWallet(
    chain: BlockchainChainDbValue,
  ): Promise<TransactionWalletRecord | null> {
    return this.service.getDefaultUserDepositWallet(chain);
  }

  async getWithdrawalSourceWallet(chain: string): Promise<TransactionWalletRecord | null> {
    return this.service.getWithdrawalSourceWallet(chain);
  }

  async waitForTronBalanceReflectSweep(
    chain: 'TRON_MAINNET' | 'TRON_NILE' | 'TRON_SHASTA',
    address: string,
    reserveSun?: number,
  ): Promise<void> {
    return this.service.waitForTronBalanceReflectSweep(chain, address, reserveSun);
  }

  async waitForTronBalanceReflectFund(
    chain: 'TRON_MAINNET' | 'TRON_NILE' | 'TRON_SHASTA',
    address: string,
    balanceSunBeforeTx: number,
  ): Promise<void> {
    return this.service.waitForTronBalanceReflectFund(chain, address, balanceSunBeforeTx);
  }

  async getTronNativeBalanceSun(
    chain: 'TRON_MAINNET' | 'TRON_NILE' | 'TRON_SHASTA',
    address: string,
  ): Promise<number> {
    return this.service.getTronNativeBalanceSun(chain, address);
  }
}
