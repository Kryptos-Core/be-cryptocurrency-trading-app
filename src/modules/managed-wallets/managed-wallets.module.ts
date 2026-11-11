import { Module } from '@nestjs/common';
import { WalletEncryptionService } from '@/common/services';
import { SystemConfigModule } from '@/modules/system-config/system-config.module';
import { TreasuryModule } from '@/modules/treasury/treasury.module';
import {
  GetDepositMethodsQuery,
  GetManagedWalletDepositDefaultsQuery,
  GetManagedWalletDetailQuery,
  GetManagedWalletsQuery,
  GetManagedWalletTransactionsQuery,
} from './application/queries';
import {
  ClearDepositDefaultUseCase,
  CreateManagedWalletUseCase,
  DeactivateManagedWalletUseCase,
  SendManagedWalletTransactionUseCase,
  SetDepositDefaultUseCase,
  SetRecommendedChainUseCase,
} from './application/use-cases';
import { DepositMethodsController } from './deposit-methods.controller';
import { MANAGED_WALLETS_DATA_REPOSITORY } from './domain/ports';
import { ManagedWalletsController } from './managed-wallets.controller';
import { ManagedWalletsService } from './managed-wallets.service';
import { ManagedWalletsDataRepository } from './repositories/managed-wallets-data.repository';

@Module({
  imports: [TreasuryModule, SystemConfigModule],
  controllers: [ManagedWalletsController, DepositMethodsController],
  providers: [
    ManagedWalletsDataRepository,
    {
      provide: MANAGED_WALLETS_DATA_REPOSITORY,
      useExisting: ManagedWalletsDataRepository,
    },
    ManagedWalletsService,
    WalletEncryptionService,
    // Queries
    GetManagedWalletsQuery,
    GetManagedWalletDepositDefaultsQuery,
    GetManagedWalletDetailQuery,
    GetManagedWalletTransactionsQuery,
    GetDepositMethodsQuery,
    // Use-cases
    CreateManagedWalletUseCase,
    SendManagedWalletTransactionUseCase,
    SetDepositDefaultUseCase,
    ClearDepositDefaultUseCase,
    SetRecommendedChainUseCase,
    DeactivateManagedWalletUseCase,
  ],
  exports: [ManagedWalletsService],
})
export class ManagedWalletsModule {}
