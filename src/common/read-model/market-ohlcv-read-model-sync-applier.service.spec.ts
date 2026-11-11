import { OutboxIntegrationEventType } from '@/common/integration-events/integration-event-catalog';
import type { DbExecutor } from '@/db/transaction-context';
import { MarketOhlcvReadModelSyncApplierService } from './market-ohlcv-read-model-sync-applier.service';

describe('MarketOhlcvReadModelSyncApplierService', () => {
  function createExecutorStub(existingRows: Record<string, unknown>[] = []) {
    const inserted: Record<string, unknown>[] = [];
    const updates: { values: Record<string, unknown> }[] = [];

    const selectChain = {
      from: () => ({
        where: () => ({
          limit: async () => existingRows,
        }),
      }),
    };

    const insertChain = {
      values: (row: Record<string, unknown>) => {
        inserted.push(row);
        return Promise.resolve(undefined);
      },
    };

    const updateChain = {
      set: (values: Record<string, unknown>) => {
        updates.push({ values });
        return {
          where: async () => undefined,
        };
      },
    };

    const executor = {
      select: () => selectChain,
      insert: () => insertChain,
      update: () => updateChain,
    } as unknown as DbExecutor;

    return { executor, inserted, updates };
  }

  const tradePayload = {
    tradeId: 'trade-1',
    pairId: 'pair-1',
    makerOrderId: 'maker-1',
    takerOrderId: 'taker-1',
    price: '100',
    amount: '0.5',
    makerFee: '0',
    takerFee: '0',
    feeCurrencyId: 'usdt',
    executedAt: '2026-04-25T10:03:00.000Z',
  };

  it('creates OHLCV rows for a first trade across configured intervals', async () => {
    const service = new MarketOhlcvReadModelSyncApplierService();
    const { executor, inserted, updates } = createExecutorStub();

    await service.applyFromOutboxRow(executor, {
      id: 'outbox-1',
      event_type: OutboxIntegrationEventType.TradeExecutedV1,
      payload: tradePayload,
    } as never);

    expect(inserted).toHaveLength(6);
    expect(inserted[0]).toEqual(
      expect.objectContaining({
        pair_id: 'pair-1',
        interval_sec: 60,
        open: '100',
        high: '100',
        low: '100',
        close: '100',
        volume: '0.5',
        quote_volume: '50',
        trades_count: 1,
        last_trade_id: 'trade-1',
        last_outbox_id: 'outbox-1',
      }),
    );
    expect(updates).toHaveLength(0);
  });

  it('updates OHLCV row when candle already exists', async () => {
    const service = new MarketOhlcvReadModelSyncApplierService();
    const { executor, inserted, updates } = createExecutorStub([
      {
        high: '90',
        low: '80',
        volume: '1',
        quote_volume: '85',
        trades_count: 2,
      },
    ]);

    await service.applyFromOutboxRow(executor, {
      id: 'outbox-2',
      event_type: OutboxIntegrationEventType.TradeExecutedV1,
      payload: tradePayload,
    } as never);

    expect(updates).toHaveLength(6);
    expect(updates[0].values).toEqual(
      expect.objectContaining({
        high: '100',
        low: '80',
        close: '100',
        volume: '1.5',
        quote_volume: '135',
        trades_count: 3,
        last_trade_id: 'trade-1',
        last_outbox_id: 'outbox-2',
      }),
    );
    expect(inserted).toHaveLength(0);
  });

  it('throws on invalid payload', async () => {
    const service = new MarketOhlcvReadModelSyncApplierService();
    const { executor, inserted } = createExecutorStub();

    await expect(
      service.applyFromOutboxRow(executor, {
        id: 'outbox-3',
        event_type: OutboxIntegrationEventType.TradeExecutedV1,
        payload: { invalid: true },
      } as never),
    ).rejects.toThrow('INVALID_TRADE_EXECUTED_OUTBOX_PAYLOAD');

    expect(inserted).toHaveLength(0);
  });
});
