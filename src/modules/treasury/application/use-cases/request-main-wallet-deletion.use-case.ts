import { Injectable } from '@nestjs/common';
import { TreasuryMainWalletService } from '../../treasury-main-wallet.service';
import type { MainWalletDto } from '../../treasury-main-wallet.service';

@Injectable()
export class RequestMainWalletDeletionUseCase {
  constructor(private readonly service: TreasuryMainWalletService) {}

  async execute(mainWalletId: string, actorUserId: string): Promise<MainWalletDto> {
    return this.service.requestMainWalletDeletion(mainWalletId, actorUserId);
  }
}
