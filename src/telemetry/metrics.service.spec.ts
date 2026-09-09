import { MetricsService } from './metrics.service';

/**
 * Contract tests for MetricsService domain methods.
 *
 * These tests pin the public surface area that downstream services depend on:
 *   - Outbox relay / DLQ / alerting / circuit-breaker
 *   - Kafka / projection consumers
 *   - ClickHouse audit consumer
 *   - Reconciliation jobs
 *   - Market read-model reconciliation
 *
 * Implementation may change (e.g. swap in-memory map for prom-client), but
 * method names, parameter order, return type, and observable behaviour must
 * stay stable — the existing *.spec.ts files in the codebase already mock
 * these methods by name.
 */
describe('MetricsService — domain contract', () => {
  let metrics: MetricsService;

  beforeEach(() => {
    metrics = new MetricsService();
  });

  // -------------------------------------------------------------------------
  // Outbox relay (called by src/common/outbox/outbox-relay.service.ts)
  // -------------------------------------------------------------------------
  describe('Outbox relay', () => {
    it('incrementOutboxRelayPublished(eventType)', () => {
      expect(() => metrics.incrementOutboxRelayPublished('trade.executed')).not.toThrow();
    });

    it('incrementOutboxRelayFailure(eventType)', () => {
      expect(() => metrics.incrementOutboxRelayFailure('trade.executed')).not.toThrow();
    });

    it('incrementOutboxRelayDeadLettered(eventType)', () => {
      expect(() => metrics.incrementOutboxRelayDeadLettered('trade.executed')).not.toThrow();
    });

    it('incrementOutboxRelayRetryScheduled(eventType)', () => {
      expect(() => metrics.incrementOutboxRelayRetryScheduled('trade.executed')).not.toThrow();
    });

    it('incrementOutboxRelayDlqRetrySkipped(eventType)', () => {
      expect(() => metrics.incrementOutboxRelayDlqRetrySkipped('trade.executed')).not.toThrow();
    });

    it('setOutboxBacklog(scope, count)', () => {
      expect(() => metrics.setOutboxBacklog('all', 42)).not.toThrow();
    });

    it('setOutboxDeadLetterRows(count)', () => {
      expect(() => metrics.setOutboxDeadLetterRows(7)).not.toThrow();
    });

    it('setOutboxRetryScheduledRows(count)', () => {
      expect(() => metrics.setOutboxRetryScheduledRows(3)).not.toThrow();
    });

    it('setOutboxOldestUnpublishedAgeSeconds(seconds)', () => {
      expect(() => metrics.setOutboxOldestUnpublishedAgeSeconds(120)).not.toThrow();
    });

    it('setOutboxOldestDeadLetterAgeSeconds(seconds)', () => {
      expect(() => metrics.setOutboxOldestDeadLetterAgeSeconds(45)).not.toThrow();
    });

    it('recordOutboxFlushDuration(durationMs)', () => {
      expect(() => metrics.recordOutboxFlushDuration(123)).not.toThrow();
    });
  });

  // -------------------------------------------------------------------------
  // Outbox DLQ publisher + alerting (kafka-outbox-dlq-publisher, alerting-collector)
  // -------------------------------------------------------------------------
  describe('Outbox DLQ + alerting', () => {
    it('incrementOutboxDlqPublished(eventType)', () => {
      expect(() => metrics.incrementOutboxDlqPublished('trade.executed')).not.toThrow();
    });

    it('incrementOutboxDlqPublishFailure(eventType)', () => {
      expect(() => metrics.incrementOutboxDlqPublishFailure('trade.executed')).not.toThrow();
    });

    it('setOutboxRelayAlertSeverity(severity)', () => {
      // severity is 0 (none) / 1 (warning) / 2 (critical) per spec
      expect(() => metrics.setOutboxRelayAlertSeverity(1)).not.toThrow();
      expect(() => metrics.setOutboxRelayAlertSeverity(2)).not.toThrow();
      expect(() => metrics.setOutboxRelayAlertSeverity(0)).not.toThrow();
    });
  });

  // -------------------------------------------------------------------------
  // Circuit breaker (kafka-producer-circuit-breaker.service.ts)
  // -------------------------------------------------------------------------
  describe('Circuit breaker', () => {
    it('setCircuitBreakerState(name, state)', () => {
      expect(() => metrics.setCircuitBreakerState('kafka-producer', 2)).not.toThrow();
    });

    it('incrementCircuitBreakerTripped(name, reason)', () => {
      expect(() =>
        metrics.incrementCircuitBreakerTripped('kafka-producer', 'failure_threshold'),
      ).not.toThrow();
    });
  });

  // -------------------------------------------------------------------------
  // Kafka + projection consumers (kafka-consumer-runner, projection-consumer-runner)
  // -------------------------------------------------------------------------
  describe('Projection / Kafka consumers', () => {
    it('setProjectionConsumerState(consumerName, state)', () => {
      expect(() => metrics.setProjectionConsumerState('trades', 1)).not.toThrow();
    });

    it('incrementProjectionConsumerProcessed(value)', () => {
      expect(() => metrics.incrementProjectionConsumerProcessed(1)).not.toThrow();
    });

    it('incrementProjectionConsumerSkipped(consumerName, reason)', () => {
      expect(() => metrics.incrementProjectionConsumerSkipped('trades', 'circuit_open')).not.toThrow();
    });

    it('incrementProjectionConsumerFailures(consumerName)', () => {
      expect(() => metrics.incrementProjectionConsumerFailures('trades')).not.toThrow();
    });

    it('recordKafkaPublishDuration(topic, eventType, durationMs)', () => {
      expect(() => metrics.recordKafkaPublishDuration('trading.trade.executed', 'trade.executed', 12)).not.toThrow();
    });
  });

  // -------------------------------------------------------------------------
  // ClickHouse audit consumer (clickhouse-audit-consumer.service.ts)
  // -------------------------------------------------------------------------
  describe('ClickHouse audit', () => {
    it('incrementClickHouseAuditProcessed(value)', () => {
      expect(() => metrics.incrementClickHouseAuditProcessed(50)).not.toThrow();
    });

    it('incrementClickHouseAuditFailed(value)', () => {
      expect(() => metrics.incrementClickHouseAuditFailed(3)).not.toThrow();
    });
  });

  // -------------------------------------------------------------------------
  // Reconciliation (reconciliation.service.ts)
  // -------------------------------------------------------------------------
  describe('Reconciliation', () => {
    it('setReconciliationBalanceDriftTotal(count)', () => {
      expect(() => metrics.setReconciliationBalanceDriftTotal(5)).not.toThrow();
    });

    it('setReconciliationBalanceCriticalTotal(count)', () => {
      expect(() => metrics.setReconciliationBalanceCriticalTotal(1)).not.toThrow();
    });

    it('setReconciliationTradesMismatch(windowMinutes, pgCount, readCount)', () => {
      expect(() => metrics.setReconciliationTradesMismatch(5, 100, 98)).not.toThrow();
    });

    it('setReconciliationOutboxBacklog(count)', () => {
      expect(() => metrics.setReconciliationOutboxBacklog(1200)).not.toThrow();
    });

    it('setReconciliationDlqCount(count)', () => {
      expect(() => metrics.setReconciliationDlqCount(8)).not.toThrow();
    });

    it('setReconciliationOhlcvDrift(intervalSec, driftPercent)', () => {
      expect(() => metrics.setReconciliationOhlcvDrift(60, 0.5)).not.toThrow();
    });
  });

  // -------------------------------------------------------------------------
  // Market read-model reconciliation (market-read-model-reconciliation.service.ts)
  // -------------------------------------------------------------------------
  describe('Market read-model', () => {
    it('setMarketReadModelTradeDrift(windowHours, drift)', () => {
      expect(() => metrics.setMarketReadModelTradeDrift(24, 2)).not.toThrow();
    });

    it('setMarketReadModelTickerDrift(windowHours, drift)', () => {
      expect(() => metrics.setMarketReadModelTickerDrift(24, 1)).not.toThrow();
    });

    it('setMarketReadModelTickerStalePairs(windowHours, count)', () => {
      expect(() => metrics.setMarketReadModelTickerStalePairs(24, 4)).not.toThrow();
    });

    it('setMarketReadModelOhlcvDrift(windowHours, intervalSec, drift)', () => {
      expect(() => metrics.setMarketReadModelOhlcvDrift(24, 60, 0.1)).not.toThrow();
    });

    it('setMarketReadModelProjectionLagSeconds(projection, lagSeconds)', () => {
      expect(() => metrics.setMarketReadModelProjectionLagSeconds('trades', 120)).not.toThrow();
      expect(() => metrics.setMarketReadModelProjectionLagSeconds('tickers', 80)).not.toThrow();
      expect(() => metrics.setMarketReadModelProjectionLagSeconds('ohlcv', 30)).not.toThrow();
    });

    it('setMarketReadModelAlertSeverity(severity)', () => {
      expect(() => metrics.setMarketReadModelAlertSeverity(0)).not.toThrow();
      expect(() => metrics.setMarketReadModelAlertSeverity(1)).not.toThrow();
      expect(() => metrics.setMarketReadModelAlertSeverity(2)).not.toThrow();
    });
  });
});

/**
 * Sanity: the existing generic methods stay alive so we can incrementally
 * migrate from the in-memory stub to a Prometheus exporter without breaking
 * any caller.
 */
describe('MetricsService — generic helpers (kept for backwards compat)', () => {
  let metrics: MetricsService;

  beforeEach(() => {
    metrics = new MetricsService();
  });

  it('incrementCounter(name, value?, tags?) accumulates', () => {
    metrics.incrementCounter('foo_total', 1, { kind: 'a' });
    metrics.incrementCounter('foo_total', 2, { kind: 'a' });
    return metrics.getAllMetrics().then((snapshot) => {
      const entries = Object.entries(snapshot).filter(([k]) => k.startsWith('foo_total:'));
      expect(entries.length).toBeGreaterThan(0);
    });
  });

  it('setGauge(name, value, tags?) overwrites', () => {
    metrics.setGauge('bar_gauge', 5, { shard: '0' });
    metrics.setGauge('bar_gauge', 9, { shard: '0' });
    return metrics.getAllMetrics().then((snapshot) => {
      const entry = Object.entries(snapshot).find(([k]) => k.startsWith('bar_gauge:'));
      expect(entry?.[1]).toBe(9);
    });
  });

  it('recordHistogram(name, value, tags?) stores latest sample', () => {
    metrics.recordHistogram('lat_ms', 12, { op: 'x' });
    return metrics.getAllMetrics().then((snapshot) => {
      const entry = Object.entries(snapshot).find(([k]) => k.startsWith('lat_ms:'));
      expect(entry?.[1]).toBe(12);
    });
  });

  it('different tag sets produce different keys', () => {
    metrics.setGauge('drift', 1, { window_hours: '24' });
    metrics.setGauge('drift', 7, { window_hours: '48' });
    return metrics.getAllMetrics().then((snapshot) => {
      const entries = Object.entries(snapshot).filter(([k]) => k.startsWith('drift:'));
      expect(entries).toHaveLength(2);
    });
  });
});
