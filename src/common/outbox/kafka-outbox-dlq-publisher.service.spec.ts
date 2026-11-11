import type { ConfigService } from '@nestjs/config';
import type { IntegrationOutboxRow } from '@/db/schema/outbox-types';
import type { MetricsService } from '@/telemetry/metrics.service';
import {
  KafkaOutboxDlqPublisher,
  NoopOutboxDlqPublisher,
} from './kafka-outbox-dlq-publisher.service';

function makeRow(): IntegrationOutboxRow {
  return {
    id: 'test-id',
    aggregate_type: 'trade',
    aggregate_id: 'agg-1',
    event_type: 'trade.executed',
    payload: { symbol: 'BTCUSDT' },
    occurred_at: new Date('2026-05-01T00:00:00.000Z'),
    published_at: null,
    dedupe_key: null,
    schema_version: 1,
    correlation_id: 'corr-1',
    causation_id: null,
    partition_key: 'BTC-USDT',
    kafka_topic: 'trading.trade.executed',
    kafka_partition: null,
    kafka_offset: null,
    kafka_published_at: null,
    publish_attempts: 5,
    last_publish_error: 'kafka connection timeout',
    next_retry_at: null,
    dead_lettered_at: new Date('2026-05-01T00:05:00.000Z'),
    dlq_retry_count: 0,
  };
}

describe('KafkaOutboxDlqPublisher', () => {
  describe('isEnabled', () => {
    it('returns true when KAFKA_DLQ_TOPIC_ENABLED is not false', () => {
      const configService = {
        get: jest.fn((key: string) => {
          if (key === 'KAFKA_DLQ_TOPIC_ENABLED') return 'true';
          return undefined;
        }),
      } as unknown as ConfigService;

      const publisher = new KafkaOutboxDlqPublisher(
        configService,
        { incrementOutboxDlqPublished: jest.fn(), incrementOutboxDlqPublishFailure: jest.fn() } as unknown as MetricsService,
      );

      expect(publisher.isEnabled()).toBe(true);
    });

    it('returns true when KAFKA_DLQ_TOPIC_ENABLED is not set', () => {
      const configService = {
        get: jest.fn().mockReturnValue(undefined),
      } as unknown as ConfigService;

      const publisher = new KafkaOutboxDlqPublisher(
        configService,
        { incrementOutboxDlqPublished: jest.fn(), incrementOutboxDlqPublishFailure: jest.fn() } as unknown as MetricsService,
      );

      expect(publisher.isEnabled()).toBe(true);
    });

    it('returns false when KAFKA_DLQ_TOPIC_ENABLED is false', () => {
      const configService = {
        get: jest.fn((key: string) => {
          if (key === 'KAFKA_DLQ_TOPIC_ENABLED') return 'false';
          return undefined;
        }),
      } as unknown as ConfigService;

      const publisher = new KafkaOutboxDlqPublisher(
        configService,
        { incrementOutboxDlqPublished: jest.fn(), incrementOutboxDlqPublishFailure: jest.fn() } as unknown as MetricsService,
      );

      expect(publisher.isEnabled()).toBe(false);
    });

    it('returns false when KAFKA_DLQ_TOPIC_ENABLED is FALSE (uppercase)', () => {
      const configService = {
        get: jest.fn((key: string) => {
          if (key === 'KAFKA_DLQ_TOPIC_ENABLED') return 'FALSE';
          return undefined;
        }),
      } as unknown as ConfigService;

      const publisher = new KafkaOutboxDlqPublisher(
        configService,
        { incrementOutboxDlqPublished: jest.fn(), incrementOutboxDlqPublishFailure: jest.fn() } as unknown as MetricsService,
      );

      expect(publisher.isEnabled()).toBe(false);
    });
  });

  describe('publishDlq', () => {
    it('skips publishing when disabled', async () => {
      const configService = {
        get: jest.fn((key: string) => {
          if (key === 'KAFKA_DLQ_TOPIC_ENABLED') return 'false';
          return undefined;
        }),
      } as unknown as ConfigService;

      const metricsService = {
        incrementOutboxDlqPublished: jest.fn(),
        incrementOutboxDlqPublishFailure: jest.fn(),
      } as unknown as MetricsService;

      const publisher = new KafkaOutboxDlqPublisher(configService, metricsService);
      const row = makeRow();

      await publisher.publishDlq(row, new Error('boom'));

      expect(metricsService.incrementOutboxDlqPublished).not.toHaveBeenCalled();
    });
  });
});

describe('NoopOutboxDlqPublisher', () => {
  it('isEnabled returns false', () => {
    const publisher = new NoopOutboxDlqPublisher();
    expect(publisher.isEnabled()).toBe(false);
  });

  it('publishDlq does nothing', async () => {
    const publisher = new NoopOutboxDlqPublisher();
    const row = makeRow();
    await publisher.publishDlq(row, new Error('boom'));
  });
});
