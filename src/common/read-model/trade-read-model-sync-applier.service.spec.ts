import { OutboxIntegrationEventType } from '@/common/integration-events/integration-event-catalog';
import type { DbExecutor } from '@/db/transaction-context';
import { TradeReadModelSyncApplierService } from './trade-read-model-sync-applier.service';

describe('TradeReadModelSyncApplierService', () => {
  function createExecutorStub() {
    const inserted: Record<string, unknown>[] = [];
    const conflicts: { target: unknown; set: Record<string, unknown> }[] = [];

    const insertChain = {
      values: (row: Record<string, unknown>) => {
        inserted.push(row);
        return {
          onConflictDoUpdate: async (config: { target: unknown; set: Record<string, unknown> }) => {
            conflicts.push(config);
          },
        };
      },
    };

    const executor = {
      insert: () => insertChain,
    } as unknown as DbExecutor;

    return { executor, inserted, conflicts };
  }

  it('upserts read market trade from canonical envelope payload', async () => {
    const service = new TradeReadModelSyncApplierService();
    const { executor, inserted, conflicts } = createExecutorStub();

    await service.applyFromOutboxRow(executor, {
      id: 'outbox-1',
      event_type: OutboxIntegrationEventType.TradeExecutedV1,
      payload: {
        eventId: 'evt-1',
        eventType: OutboxIntegrationEventType.TradeExecutedV1,
        aggregateType: 'trade',
        aggregateId: 'trade-1',
        occurredAt: '2026-04-25T10:00:00.000Z',
        schemaVersion: 1,
        payload: {
          tradeId: 'trade-1',
          pairId: 'pair-1',
          makerOrderId: 'maker-1',
          takerOrderId: 'taker-1',
          price: '123.45',
          amount: '0.5',
          makerFee: '0.01',
          takerFee: '0.02',
          feeCurrencyId: 'usdt',
          executedAt: '2026-04-25T10:00:00.000Z',
        },
      },
    } as never);

    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toEqual(
      expect.objectContaining({
        trade_id: 'trade-1',
        pair_id: 'pair-1',
        maker_order_id: 'maker-1',
        taker_order_id: 'taker-1',
        last_outbox_id: 'outbox-1',
      }),
    );
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].set).toEqual(
      expect.objectContaining({
        pair_id: 'pair-1',
        last_outbox_id: 'outbox-1',
      }),
    );
  });

  it('throws on invalid payload', async () => {
    const service = new TradeReadModelSyncApplierService();
    const { executor, inserted } = createExecutorStub();

    await expect(
      service.applyFromOutboxRow(executor, {
        id: 'outbox-2',
        event_type: OutboxIntegrationEventType.TradeExecutedV1,
        payload: { invalid: true },
      } as never),
    ).rejects.toThrow('INVALID_TRADE_EXECUTED_OUTBOX_PAYLOAD');

    expect(inserted).toHaveLength(0);
  });
});
