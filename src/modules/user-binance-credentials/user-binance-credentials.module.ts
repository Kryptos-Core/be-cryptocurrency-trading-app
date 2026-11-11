import { Module } from '@nestjs/common';
import { BinanceCredentialsEncryptionService } from './infrastructure/binance-credentials-encryption.service';
import { UserBinanceCredentialsRepository } from './infrastructure/user-binance-credentials.repository';
import { UserBinanceCredentialsService } from './user-binance-credentials.service';
import { UserBinanceCredentialsController } from './user-binance-credentials.controller';

@Module({
  controllers: [UserBinanceCredentialsController],
  providers: [
    BinanceCredentialsEncryptionService,
    UserBinanceCredentialsRepository,
    UserBinanceCredentialsService,
  ],
  exports: [UserBinanceCredentialsService],
})
export class UserBinanceCredentialsModule {}
