import { Test } from '@nestjs/testing';
import type { DbExecutor } from '@/db/transaction-context';
import { ProcessedIntegrationEventsService } from './processed-integration-events.service';

/**
 * Minimal Drizzle executor stub covering the two queries the service uses:
 * a select of one column, and an insert with `onConflictDoNothing`.
 */
function createExecutorStub(options: { alreadyProcessed?: boolean } = {}) {
  const inserted: Record<string, unknown>[] = [];
  let conflictClauseCalled = false;

  const executor = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => (options.alreadyProcessed ? [{ id: 'existing' }] : []),
        }),
      }),
    }),
    insert: (_table: unknown) => ({
      values: (row: Record<string, unknown>) => ({
        onConflictDoNothing: async () => {
          conflictClauseCalled = true;
          inserted.push(row);
        },
      }),
    }),
  } as unknown as DbExecutor;

  return {
    executor,
    inserted,
    get conflictClauseCalled() {
      return conflictClauseCalled;
    },
  };
}

describe('ProcessedIntegrationEventsService', () => {
  it('runOnce skips callback when event already processed', async () => {
    const { executor } = createExecutorStub({ alreadyProcessed: true });

    const moduleRef = await Test.createTestingModule({
      providers: [ProcessedIntegrationEventsService],
    }).compile();

    const service = moduleRef.get(ProcessedIntegrationEventsService);
    const callback = jest.fn();

    const result = await service.runOnce(
      executor,
      'consumer-a',
      'event-1',
      'trade.executed',
      callback,
    );

    expect(result).toEqual({ skipped: true });
    expect(callback).not.toHaveBeenCalled();
  });

  it('runOnce executes callback then marks processed when event is new', async () => {
    const stub = createExecutorStub();

    const moduleRef = await Test.createTestingModule({
      providers: [ProcessedIntegrationEventsService],
    }).compile();

    const service = moduleRef.get(ProcessedIntegrationEventsService);
    const callback = jest.fn().mockResolvedValue('ok');

    const result = await service.runOnce(
      stub.executor,
      'consumer-b',
      'event-2',
      'wallet.balance_changed',
      callback,
    );

    expect(result).toEqual({ skipped: false, result: 'ok' });
    expect(callback).toHaveBeenCalledTimes(1);
    expect(stub.inserted).toHaveLength(1);
    expect(stub.conflictClauseCalled).toBe(true);
    expect(stub.inserted[0]).toMatchObject({
      consumer_name: 'consumer-b',
      event_id: 'event-2',
      event_type: 'wallet.balance_changed',
    });
  });

  it('hasProcessed returns false when no row matches', async () => {
    const { executor } = createExecutorStub();

    const moduleRef = await Test.createTestingModule({
      providers: [ProcessedIntegrationEventsService],
    }).compile();

    const service = moduleRef.get(ProcessedIntegrationEventsService);

    await expect(service.hasProcessed(executor, 'consumer-c', 'event-3')).resolves.toBe(false);
  });
});
