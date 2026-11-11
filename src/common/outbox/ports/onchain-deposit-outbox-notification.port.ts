import type { IntegrationOutboxRow } from '@/db/schema/outbox-types';
import type { DbExecutor } from '@/db/transaction-context';

export const ONCHAIN_DEPOSIT_OUTBOX_NOTIFICATION = Symbol(
  'ONCHAIN_DEPOSIT_OUTBOX_NOTIFICATION',
);

export interface OnchainDepositOutboxNotificationPort {
  applyFromOutboxRow(executor: DbExecutor, row: IntegrationOutboxRow): Promise<void>;
}
