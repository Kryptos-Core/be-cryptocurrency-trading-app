import type { TransactionContext } from '@/common/types/transaction-context';
import type {
  PaymentConfigTransitioningRow,
  PaymentMethodConfigRecord,
  PaymentMethodConfigSummary,
  PaymentMethodStatus,
  PaymentMethodType,
} from '../../contracts';

export interface PaymentConfigRepositoryPort {
  findActive(
    type: PaymentMethodType,
    network: string,
  ): Promise<PaymentMethodConfigRecord | null>;
  findAll(): Promise<PaymentMethodConfigSummary[]>;
  findById(id: string | number): Promise<PaymentMethodConfigRecord | null>;
  upsert(
    configId: string,
    type: PaymentMethodType,
    network: string,
    displayName: string,
    encryptedConfig: string,
    gracePeriodMinutes: number,
    sortOrder: number,
    userId: string,
  ): Promise<PaymentMethodConfigRecord>;
  setStatus(
    configId: string,
    status: PaymentMethodStatus,
    userId: string,
    ctx?: TransactionContext,
  ): Promise<PaymentMethodConfigRecord>;
  findTransitioningPastGrace(): Promise<PaymentConfigTransitioningRow[]>;
  countPendingTransactions(): Promise<number>;
}
