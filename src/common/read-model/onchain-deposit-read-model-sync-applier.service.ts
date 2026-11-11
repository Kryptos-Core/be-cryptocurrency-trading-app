import { Injectable, Logger } from '@nestjs/common';
import { unwrapCanonicalIntegrationEventPayload } from '@/common/integration-events/canonical-integration-event-envelope';
import { OutboxIntegrationEventType } from '@/common/integration-events/integration-event-catalog';
import type { OnchainDepositOutboxPayloadV1 } from '@/common/integration-events/onchain-deposit-outbox-payload';
import { isOnchainDepositOutboxPayloadV1 } from '@/common/integration-events/onchain-deposit-outbox-payload';
import { readOnchainDeposits } from '@/db/schema/read-models';
import type { IntegrationOutboxRow } from '@/db/schema/outbox-types';
import type { DbExecutor } from '@/db/transaction-context';
import { eq } from 'drizzle-orm';

function parsePayload(row: IntegrationOutboxRow): OnchainDepositOutboxPayloadV1 | null {
  const envelopePayload = unwrapCanonicalIntegrationEventPayload<OnchainDepositOutboxPayloadV1>(
    row.payload,
  );
  if (isOnchainDepositOutboxPayloadV1(envelopePayload)) return envelopePayload;

  const legacy = row.payload as unknown;
  if (isOnchainDepositOutboxPayloadV1(legacy)) return legacy;

  return null;
}

@Injectable()
export class OnchainDepositReadModelSyncApplierService {
  private readonly logger = new Logger(OnchainDepositReadModelSyncApplierService.name);

  async applyFromOutboxRow(executor: DbExecutor, row: IntegrationOutboxRow): Promise<void> {
    const p = parsePayload(row);
    if (!p) {
      this.logger.warn(`Invalid onchain deposit outbox payload id=${row.id}`);
      throw new Error('INVALID_ONCHAIN_DEPOSIT_OUTBOX_PAYLOAD');
    }

    switch (row.event_type) {
      case OutboxIntegrationEventType.OnchainDepositSubmittedV1:
        await this.applySubmitted(executor, row.id, p);
        return;
      case OutboxIntegrationEventType.OnchainDepositSettledV1:
      case OutboxIntegrationEventType.DepositMatchedV1:
        await this.applySettled(executor, row.id, p);
        return;
      default:
        throw new Error(`Unexpected event_type for deposit applier: ${row.event_type}`);
    }
  }

  private async applySubmitted(
    executor: DbExecutor,
    outboxId: string,
    p: OnchainDepositOutboxPayloadV1,
  ): Promise<void> {
    const createdAt = new Date(p.createdAt);
    const confirmedAt = p.confirmedAt != null ? new Date(p.confirmedAt) : null;

    await executor
      .insert(readOnchainDeposits)
      .values({
        tx_id: p.txId,
        user_id: p.userId,
        chain: p.chain,
        type: 'DEPOSIT',
        tx_hash: p.txHash,
        from_address: p.fromAddress,
        to_address: p.toAddress,
        amount: p.amount,
        status: p.status,
        confirmations: p.confirmations,
        settled: p.settled,
        credited_currency_id: p.creditedCurrencyId ?? null,
        credited_amount: p.creditedAmount ?? null,
        conversion_rate: p.conversionRate ?? null,
        created_at: createdAt,
        confirmed_at: confirmedAt,
        last_outbox_id: outboxId,
      })
      .onConflictDoUpdate({
        target: readOnchainDeposits.tx_id,
        set: {
          user_id: p.userId,
          chain: p.chain,
          type: 'DEPOSIT',
          tx_hash: p.txHash,
          from_address: p.fromAddress,
          to_address: p.toAddress,
          amount: p.amount,
          status: p.status,
          confirmations: p.confirmations,
          settled: p.settled,
          credited_currency_id: p.creditedCurrencyId ?? null,
          credited_amount: p.creditedAmount ?? null,
          conversion_rate: p.conversionRate ?? null,
          created_at: createdAt,
          confirmed_at: confirmedAt,
          last_outbox_id: outboxId,
        },
      });
  }

  private async applySettled(
    executor: DbExecutor,
    outboxId: string,
    p: OnchainDepositOutboxPayloadV1,
  ): Promise<void> {
    const existingRows = await executor
      .select()
      .from(readOnchainDeposits)
      .where(eq(readOnchainDeposits.tx_id, p.txId))
      .limit(1);
    const existing = existingRows[0];

    const createdAt = existing?.created_at ?? new Date(p.createdAt);
    const confirmedAt =
      p.confirmedAt != null ? new Date(p.confirmedAt) : (existing?.confirmed_at ?? new Date());

    await executor
      .insert(readOnchainDeposits)
      .values({
        tx_id: p.txId,
        user_id: p.userId,
        chain: p.chain,
        type: 'DEPOSIT',
        tx_hash: p.txHash,
        from_address: p.fromAddress,
        to_address: p.toAddress,
        amount: p.amount,
        status: p.status ?? 'COMPLETED',
        confirmations: p.confirmations,
        settled: true,
        credited_currency_id: p.creditedCurrencyId ?? existing?.credited_currency_id ?? null,
        credited_amount: p.creditedAmount ?? existing?.credited_amount ?? null,
        conversion_rate: p.conversionRate ?? existing?.conversion_rate ?? null,
        created_at: createdAt,
        confirmed_at: confirmedAt,
        last_outbox_id: outboxId,
      })
      .onConflictDoUpdate({
        target: readOnchainDeposits.tx_id,
        set: {
          user_id: p.userId,
          chain: p.chain,
          type: 'DEPOSIT',
          tx_hash: p.txHash,
          from_address: p.fromAddress,
          to_address: p.toAddress,
          amount: p.amount,
          status: p.status ?? 'COMPLETED',
          confirmations: p.confirmations,
          settled: true,
          credited_currency_id: p.creditedCurrencyId ?? existing?.credited_currency_id ?? null,
          credited_amount: p.creditedAmount ?? existing?.credited_amount ?? null,
          conversion_rate: p.conversionRate ?? existing?.conversion_rate ?? null,
          created_at: createdAt,
          confirmed_at: confirmedAt,
          last_outbox_id: outboxId,
        },
      });
  }
}
