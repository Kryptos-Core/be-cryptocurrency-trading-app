import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { OutboxIntegrationEventType } from '@/common/integration-events/integration-event-catalog';
import { RedisService } from '@/common/services/redis.service';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import type { IntegrationOutboxRow } from '@/db/schema/outbox-types';
import { MetricsService } from '@/telemetry/metrics.service';
import { OUTBOX_DLQ_PUBLISHER, OUTBOX_EVENT_PUBLISHER } from './outbox.constants';
import { OutboxIntegrationSyncService } from './outbox-integration-sync.service';
import { OutboxRelayService } from './outbox-relay.service';

jest.mock('@/common/utils/redis-distributed-lock', () => ({
  withDistributedLock: async (_redis: unknown, _opts: unknown, fn: () => Promise<unknown>) => fn(),
}));

function makeRow(id: string, eventType: string): IntegrationOutboxRow {
  return {
    id,
    aggregate_type: 'Test',
    aggregate_id: 'agg',
    event_type: eventType,
    payload: {
      pairId: 'p1',
      symbol: 'btcusdt',
      baseCurrencyId: 'b',
      quoteCurrencyId: 'q',
      isActive: true,
    },
    published_at: null,
    occurred_at: new Date(),
    dedupe_key: null,
    schema_version: 1,
    correlation_id: 'corr-1',
    causation_id: null,
    partition_key: 'BTC-USDT',
    kafka_topic: 'market.events',
    kafka_partition: null,
    kafka_offset: null,
    kafka_published_at: null,
    publish_attempts: 0,
    last_publish_error: null,
    next_retry_at: null,
    dead_lettered_at: null,
    dlq_retry_count: 0,
  };
}

describe('OutboxRelayService', () => {
  let integrationSync: { dispatchRow: jest.Mock };
  let outboxPublisher: { publish: jest.Mock };
  let savedRows: IntegrationOutboxRow[];
  let queryCall: number;
  let metricsService: {
    incrementOutboxRelayPublished: jest.Mock;
    incrementOutboxRelayFailure: jest.Mock;
    incrementOutboxRelayRetryScheduled: jest.Mock;
    incrementOutboxRelayDeadLettered: jest.Mock;
    incrementOutboxRelayDlqRetrySkipped: jest.Mock;
    setOutboxBacklog: jest.Mock;
    setOutboxDeadLetterRows: jest.Mock;
    setOutboxRetryScheduledRows: jest.Mock;
    setOutboxOldestUnpublishedAgeSeconds: jest.Mock;
    setOutboxOldestDeadLetterAgeSeconds: jest.Mock;
    recordOutboxFlushDuration: jest.Mock;
  };
  let dlqPublisher: { isEnabled: () => boolean; publishDlq: jest.Mock };

  /**
   * Builds a Drizzle-shaped database stub.
   *
   * `rowsSequence` supplies the rows returned by the `FOR UPDATE SKIP LOCKED`
   * select on each successive transaction. Metrics queries always resolve to
   * zero/empty so the relay loop is driven only by the lock query.
   */
  const buildCoreDb = (rowsSequence: IntegrationOutboxRow[][]) => {
    queryCall = 0;
    savedRows = [];

    const buildTx = (txIndex: number) => {
      const seq = rowsSequence[txIndex] ?? [];
      let pending: Record<string, unknown> = {};

      const chain = {
        set: (values: Record<string, unknown>) => {
          pending = values;
          return chain;
        },
        where: () => {
          if (pending.published_at || pending.last_publish_error !== undefined) {
            savedRows.push({
              ...(seq[0] ?? makeRow('unknown', 'unknown')),
              ...pending,
            } as IntegrationOutboxRow);
          }
          return chain;
        },
        returning: async () => [],
      };

      return {
        execute: jest.fn(async () => ({ rows: seq })),
        select: () => ({
          from: () => ({
            where: () => ({
              orderBy: () => ({
                limit: async () => [],
              }),
            }),
          }),
        }),
        update: jest.fn(() => chain),
      };
    };

    return {
      transaction: jest.fn(async (fn: (tx: unknown) => Promise<number>) => {
        const txIndex = queryCall;
        queryCall++;
        return fn(buildTx(txIndex));
      }),
      select: jest.fn(() => ({
        from: jest.fn(() => ({
          where: jest.fn(() => ({
            orderBy: jest.fn(() => ({
              limit: jest.fn(async () => []),
            })),
          })),
        })),
      })),
    } as unknown as CoreDb;
  };

  beforeEach(() => {
    queryCall = 0;
    savedRows = [];
    integrationSync = { dispatchRow: jest.fn().mockResolvedValue(undefined) };
    outboxPublisher = {
      publish: jest.fn().mockResolvedValue({
        kafkaPartition: 2,
        kafkaOffset: '42',
        publishedAt: new Date('2026-04-25T00:00:00.000Z'),
      }),
    };
    metricsService = {
      incrementOutboxRelayPublished: jest.fn(),
      incrementOutboxRelayFailure: jest.fn(),
      incrementOutboxRelayRetryScheduled: jest.fn(),
      incrementOutboxRelayDeadLettered: jest.fn(),
      incrementOutboxRelayDlqRetrySkipped: jest.fn(),
      setOutboxBacklog: jest.fn(),
      setOutboxDeadLetterRows: jest.fn(),
      setOutboxRetryScheduledRows: jest.fn(),
      setOutboxOldestUnpublishedAgeSeconds: jest.fn(),
      setOutboxOldestDeadLetterAgeSeconds: jest.fn(),
      recordOutboxFlushDuration: jest.fn(),
    };
    dlqPublisher = {
      isEnabled: () => true,
      publishDlq: jest.fn().mockResolvedValue(undefined),
    };
  });

  const configService = {
    get: jest.fn((key: string) => {
      switch (key) {
        case 'EVENT_OUTBOX_MAX_ATTEMPTS':
          return '3';
        case 'EVENT_OUTBOX_RETRY_BASE_MS':
          return '1000';
        default:
          return undefined;
      }
    }),
  };

  const buildService = async (db: CoreDb, config?: unknown) => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        OutboxRelayService,
        { provide: CORE_DB, useValue: db },
        { provide: RedisService, useValue: {} },
        { provide: OutboxIntegrationSyncService, useValue: integrationSync },
        { provide: ConfigService, useValue: config ?? configService },
        { provide: OUTBOX_EVENT_PUBLISHER, useValue: outboxPublisher },
        { provide: MetricsService, useValue: metricsService },
        { provide: OUTBOX_DLQ_PUBLISHER, useValue: dlqPublisher },
      ],
    }).compile();

    return moduleRef.get(OutboxRelayService);
  };

  it('marks published_at only after sync and publish succeed', async () => {
    const rowA = makeRow(
      'aaaaaaaa-aaaa-7aaa-8aaa-aaaaaaaaaaaa',
      OutboxIntegrationEventType.MarketPairCreatedV1,
    );
    const db = buildCoreDb([[rowA], []]);

    const relay = await buildService(db);
    const { published } = await relay.flushOnce();

    expect(published).toBe(1);
    expect(integrationSync.dispatchRow).toHaveBeenCalledTimes(1);
    expect(outboxPublisher.publish).toHaveBeenCalledTimes(1);
    expect(savedRows).toHaveLength(1);
    expect(savedRows[0].id).toBe(rowA.id);
    expect(savedRows[0].publish_attempts).toBe(1);
    expect(savedRows[0].kafka_partition).toBe(2);
    expect(savedRows[0].kafka_offset).toBe(42n);
    expect(savedRows[0].kafka_published_at).toEqual(new Date('2026-04-25T00:00:00.000Z'));
    expect(savedRows[0].last_publish_error).toBeNull();
    expect(savedRows[0].next_retry_at).toBeNull();
    expect(savedRows[0].dead_lettered_at).toBeNull();
    expect(savedRows[0].published_at).not.toBeNull();
    expect(metricsService.incrementOutboxRelayPublished).toHaveBeenCalledWith(rowA.event_type);
    expect(metricsService.setOutboxBacklog).toHaveBeenCalledWith('all', expect.any(Number));
    expect(metricsService.setOutboxOldestUnpublishedAgeSeconds).toHaveBeenCalledWith(
      expect.any(Number),
    );
    expect(metricsService.setOutboxOldestDeadLetterAgeSeconds).toHaveBeenCalledWith(
      expect.any(Number),
    );
  });

  it('persists retry schedule in a separate transaction after the main transaction rolls back', async () => {
    const rowA = makeRow(
      'abababab-abab-7aba-8aba-abababababab',
      OutboxIntegrationEventType.MarketPairUpdatedV1,
    );
    const db = buildCoreDb([[rowA], []]);
    outboxPublisher.publish.mockRejectedValueOnce(new Error('publisher boom'));

    const relay = await buildService(db);
    const { published } = await relay.flushOnce();

    expect(published).toBe(0);
    expect(savedRows).toHaveLength(1);
    expect(savedRows[0].publish_attempts).toBe(1);
    expect(savedRows[0].last_publish_error).toBe('publisher boom');
    expect(savedRows[0].next_retry_at).toBeInstanceOf(Date);
    expect(savedRows[0].dead_lettered_at).toBeNull();
    expect(savedRows[0].published_at).toBeNull();
    // The failed publish aborts the relay transaction; the failure state is
    // then written by a dedicated transaction so the retry schedule survives.
    expect(db.transaction).toHaveBeenCalledTimes(2);
    expect(metricsService.incrementOutboxRelayFailure).toHaveBeenCalledWith(rowA.event_type);
    expect(metricsService.incrementOutboxRelayRetryScheduled).toHaveBeenCalledWith(rowA.event_type);
  });

  it('stores retry schedule when publisher fails before max attempts', async () => {
    const rowA = makeRow(
      'bbbbbbbb-bbbb-7bbb-8bbb-bbbbbbbbbbbb',
      OutboxIntegrationEventType.MarketPairUpdatedV1,
    );
    const db = buildCoreDb([[rowA]]);
    outboxPublisher.publish.mockRejectedValueOnce(new Error('publisher boom'));

    const relay = await buildService(db);
    const { published } = await relay.flushOnce();

    expect(published).toBe(0);
    expect(savedRows).toHaveLength(1);
    expect(savedRows[0].publish_attempts).toBe(1);
    expect(savedRows[0].last_publish_error).toBe('publisher boom');
    expect(savedRows[0].next_retry_at).toBeInstanceOf(Date);
    expect(savedRows[0].dead_lettered_at).toBeNull();
    expect(savedRows[0].published_at).toBeNull();
    expect(metricsService.incrementOutboxRelayFailure).toHaveBeenCalledWith(rowA.event_type);
    expect(metricsService.incrementOutboxRelayRetryScheduled).toHaveBeenCalledWith(rowA.event_type);
  });

  it('dead-letters row when max attempts is reached', async () => {
    const rowA = makeRow(
      'cccccccc-cccc-7ccc-8ccc-cccccccccccc',
      OutboxIntegrationEventType.MarketPairUpdatedV1,
    );
    rowA.publish_attempts = 2;
    const db = buildCoreDb([[rowA]]);
    outboxPublisher.publish.mockRejectedValueOnce(new Error('still broken'));

    const relay = await buildService(db);
    const { published } = await relay.flushOnce();

    expect(published).toBe(0);
    expect(savedRows).toHaveLength(1);
    expect(savedRows[0].publish_attempts).toBe(3);
    expect(savedRows[0].dead_lettered_at).toBeInstanceOf(Date);
    expect(savedRows[0].next_retry_at).toBeNull();
    expect(savedRows[0].published_at).toBeNull();
    expect(metricsService.incrementOutboxRelayDeadLettered).toHaveBeenCalledWith(rowA.event_type);
  });

  it('stops when no more eligible rows', async () => {
    const db = buildCoreDb([[]]);
    const relay = await buildService(db);
    const { published } = await relay.flushOnce();

    expect(published).toBe(0);
    expect(integrationSync.dispatchRow).not.toHaveBeenCalled();
    expect(outboxPublisher.publish).not.toHaveBeenCalled();
  });

  it('skips dead-letter reset once dlq_retry_count reaches EVENT_OUTBOX_DLQ_MAX_RETRIES', async () => {
    const dlqRow = makeRow(
      'dddddddd-dddd-7ddd-8ddd-dddddddddddd',
      OutboxIntegrationEventType.MarketPairUpdatedV1,
    );
    dlqRow.publish_attempts = 5;
    dlqRow.dead_lettered_at = new Date('2026-04-20T00:00:00.000Z');
    dlqRow.dlq_retry_count = 3; // already at the cap

    const publishableRow = makeRow(
      'eeeeeeee-eeee-7eee-8eee-eeeeeeeeeeee',
      OutboxIntegrationEventType.MarketPairCreatedV1,
    );

    const publishUpdateChain = {
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      returning: jest.fn().mockResolvedValue([]),
    };
    const publishUpdateMock = jest.fn(() => publishUpdateChain);

    // The DLQ reset update lives on the root database handle, so it is
    // tracked separately from the publish update issued inside the relay
    // transaction.
    const resetUpdateChain = {
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      returning: jest.fn().mockResolvedValue([]),
    };
    const resetUpdateMock = jest.fn(() => resetUpdateChain);

    const db = {
      transaction: jest.fn(async (fn: (tx: unknown) => Promise<number>) => {
        const txIndex = queryCall;
        queryCall++;
        return fn({
          execute: jest.fn(async () => ({
            rows: txIndex === 0 ? [publishableRow] : [],
          })),
          select: jest.fn(() => ({
            from: () => ({
              where: () => ({
                orderBy: () => ({ limit: async () => [] }),
              }),
            }),
          })),
          update: publishUpdateMock,
        });
      }),
      select: jest.fn(() => ({
        from: jest.fn(() => ({
          where: jest.fn(() => ({
            orderBy: jest.fn(() => ({
              limit: jest.fn(async () => [dlqRow]),
            })),
          })),
        })),
      })),
      update: resetUpdateMock,
    } as unknown as CoreDb;

    const configServiceLocal = {
      get: jest.fn((key: string) => {
        switch (key) {
          case 'EVENT_OUTBOX_MAX_ATTEMPTS':
            return '5';
          case 'EVENT_OUTBOX_RETRY_BASE_MS':
            return '1000';
          case 'EVENT_OUTBOX_DLQ_MAX_RETRIES':
            return '3';
          case 'EVENT_OUTBOX_DEAD_LETTER_RETRY_PER_FLUSH':
            return '3';
          default:
            return undefined;
        }
      }),
    };

    const relay = await buildService(db, configServiceLocal);
    const { published } = await relay.flushOnce();

    expect(published).toBe(1);
    // Once published > 0 the relay walks the DLQ candidate loop.
    // With dlq_retry_count already at the cap, the skip path should fire
    // and a metrics event should be emitted with the row's event_type label.
    expect(metricsService.incrementOutboxRelayDlqRetrySkipped).toHaveBeenCalledWith(
      dlqRow.event_type,
    );
    expect(resetUpdateMock).not.toHaveBeenCalled(); // atomic reset UPDATE was not even issued
  });

  it('resets dead-letter row when dlq_retry_count is below the cap and increments the counter', async () => {
    const dlqRow = makeRow(
      'ffffffff-ffff-7fff-8fff-ffffffffffff',
      OutboxIntegrationEventType.MarketPairUpdatedV1,
    );
    dlqRow.publish_attempts = 5;
    dlqRow.dead_lettered_at = new Date('2026-04-20T00:00:00.000Z');
    dlqRow.dlq_retry_count = 1; // below cap

    const publishableRow = makeRow(
      'aaaa1111-aaaa-7aaa-8aaa-aaaaaaaaaaaa',
      OutboxIntegrationEventType.MarketPairCreatedV1,
    );

    const publishUpdateChain = {
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      returning: jest.fn().mockResolvedValue([]),
    };
    const publishUpdateMock = jest.fn(() => publishUpdateChain);

    const resetUpdateChain = {
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      returning: jest.fn().mockResolvedValue([{ id: dlqRow.id }]),
    };
    const resetUpdateMock = jest.fn(() => resetUpdateChain);

    const db = {
      transaction: jest.fn(async (fn: (tx: unknown) => Promise<number>) => {
        const txIndex = queryCall;
        queryCall++;
        return fn({
          execute: jest.fn(async () => ({
            rows: txIndex === 0 ? [publishableRow] : [],
          })),
          select: jest.fn(() => ({
            from: () => ({
              where: () => ({
                orderBy: () => ({ limit: async () => [] }),
              }),
            }),
          })),
          update: publishUpdateMock,
        });
      }),
      select: jest.fn(() => ({
        from: jest.fn(() => ({
          where: jest.fn(() => ({
            orderBy: jest.fn(() => ({
              limit: jest.fn(async () => [dlqRow]),
            })),
          })),
        })),
      })),
      update: resetUpdateMock,
    } as unknown as CoreDb;

    const configServiceLocal = {
      get: jest.fn((key: string) => {
        switch (key) {
          case 'EVENT_OUTBOX_MAX_ATTEMPTS':
            return '5';
          case 'EVENT_OUTBOX_RETRY_BASE_MS':
            return '1000';
          case 'EVENT_OUTBOX_DLQ_MAX_RETRIES':
            return '3';
          case 'EVENT_OUTBOX_DEAD_LETTER_RETRY_PER_FLUSH':
            return '3';
          default:
            return undefined;
        }
      }),
    };

    const relay = await buildService(db, configServiceLocal);
    const { published } = await relay.flushOnce();

    expect(published).toBe(1);
    // Once published > 0 the relay walks the DLQ candidate loop and calls
    // resetDeadLetterRow once per iteration. With dlq_retry_count below the
    // cap, the reset query must be issued.
    expect(resetUpdateMock).toHaveBeenCalled();
    expect(metricsService.incrementOutboxRelayDlqRetrySkipped).not.toHaveBeenCalled();
  });
});
