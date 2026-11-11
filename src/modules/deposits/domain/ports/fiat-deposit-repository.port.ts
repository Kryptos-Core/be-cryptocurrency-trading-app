import type { TransactionContext } from '@/common/types/transaction-context';
import type { FiatDepositRecord, FiatDepositStatus } from '../../contracts';

export interface FiatDepositRepositoryPort {
  createDeposit(
    depositId: string,
    userId: string,
    amount: string,
    orderCode: number,
    checkoutUrl: string,
    ctx?: TransactionContext,
  ): Promise<FiatDepositRecord>;
  updateStatus(
    orderCode: number,
    status: FiatDepositStatus,
    ctx?: TransactionContext,
  ): Promise<FiatDepositRecord>;
  findByOrderCode(orderCode: number): Promise<FiatDepositRecord | null>;
  findByUser(userId: string): Promise<FiatDepositRecord[]>;
  findAllForAdmin(params: {
    userId?: string;
    status?: string;
    skip: number;
    limit: number;
  }): Promise<{ items: FiatDepositRecord[]; total: number }>;
  transaction<R>(fn: (ctx: TransactionContext) => Promise<R>): Promise<R>;
}
