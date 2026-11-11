import { Injectable } from '@nestjs/common';
import { TreasuryMainWalletService } from '../../treasury-main-wallet.service';
import type { MainWalletDto } from '../../treasury-main-wallet.service';

@Injectable()
export class RejectMainWalletDeletionUseCase {
  constructor(private readonly service: TreasuryMainWalletService) {}

  async execute(mainWalletId: string, rejectorUserId: string): Promise<MainWalletDto> {
    return this.service.rejectMainWalletDeletion(mainWalletId, rejectorUserId);
  }
}
