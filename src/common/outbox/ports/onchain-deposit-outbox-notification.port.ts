import type { EntityManager } from 'typeorm';
import type { IntegrationOutbox } from '@/entities/integration-outbox.entity';

export const ONCHAIN_DEPOSIT_OUTBOX_NOTIFICATION = Symbol(
  'ONCHAIN_DEPOSIT_OUTBOX_NOTIFICATION',
);

export interface OnchainDepositOutboxNotificationPort {
  applyFromOutboxRow(em: EntityManager, row: IntegrationOutbox): Promise<void>;
}
