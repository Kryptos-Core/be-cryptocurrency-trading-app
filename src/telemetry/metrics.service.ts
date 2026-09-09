import { Injectable } from '@nestjs/common';
import {
  Counter,
  Gauge,
  Histogram,
  Registry,
  collectDefaultMetrics,
} from 'prom-client';

/**
 * Canonical state values for any circuit breaker reported via
 * `setCircuitBreakerState` / `setProjectionConsumerState`. Matches the
 * semantics of `src/common/outbox/circuit-breaker.ts::CircuitBreakerState`
 * but is duplicated here to avoid a runtime import (and to keep telemetry
 * decoupled from the outbox module).
 */
export enum CircuitBreakerStateMetric {
  CLOSED = 0,
  HALF_OPEN = 1,
  OPEN = 2,
}

/**
 * MetricsService
 *
 * Provides a Prometheus-compatible metrics surface for the backend.
 *
 * The service exposes two layers:
 *
 *  1. **Generic helpers** (`incrementCounter`, `setGauge`, `recordHistogram`,
 *     `getAllMetrics`) — used by ad-hoc code paths and tests. These keep
 *     their original in-memory `Map` semantics so existing behaviour is
 *     preserved.
 *
 *  2. **Domain methods** (~30 strongly-typed wrappers) — used by the 12
 *     downstream services (outbox relay, projection consumers, Kafka
 *     producers, reconciliation, market read-model, ClickHouse audit, DLQ
 *     publisher, circuit breaker, alerting collector). Each method delegates
 *     to a labelled `Counter` / `Gauge` / `Histogram` registered with the
 *     internal `Registry`. Exposed via `getRegistry()` so a controller can
 *     serve `/metrics` for Prometheus scraping.
 *
 * The domain methods intentionally accept positional primitives (no DTO
 * objects) so call-sites keep their current shape. Prometheus `label` names
 * are kept short and low-cardinality — see each method's JSDoc for the
 * expected label set.
 */
@Injectable()
export class MetricsService {
  private readonly registry = new Registry();
  private readonly counters = new Map<string, Counter>();
  private readonly gauges = new Map<string, Gauge>();
  private readonly histograms = new Map<string, Histogram>();

  // Generic helpers keep their original in-memory behaviour so existing
  // tests (and any ad-hoc callers) continue to work without changes.
  private readonly legacyMetrics = new Map<string, number>();

  constructor() {
    // Default Node.js process metrics (event loop lag, GC, heap, etc.).
    // Safe to call multiple times; prom-client dedupes by metric name.
    collectDefaultMetrics({ register: this.registry });
  }

  // ===========================================================================
  // Generic helpers (kept for backwards compatibility)
  // ===========================================================================

  incrementCounter(name: string, value = 1, tags?: Record<string, string>): void {
    const key = `${name}:${JSON.stringify(tags || {})}`;
    this.legacyMetrics.set(key, (this.legacyMetrics.get(key) || 0) + value);
  }

  setGauge(name: string, value: number, tags?: Record<string, string>): void {
    const key = `${name}:${JSON.stringify(tags || {})}`;
    this.legacyMetrics.set(key, value);
  }

  recordHistogram(name: string, value: number, tags?: Record<string, string>): void {
    const key = `${name}:${JSON.stringify(tags || {})}`;
    this.legacyMetrics.set(key, value);
  }

  async getAllMetrics(): Promise<Record<string, number>> {
    return Object.fromEntries(this.legacyMetrics);
  }

  /**
   * Returns the underlying prom-client registry so a controller can expose
   * `/metrics` for scraping. Intended for production deployments.
   */
  getRegistry(): Registry {
    return this.registry;
  }

  // ===========================================================================
  // Domain methods
  // ===========================================================================

  // ---- Outbox relay (called by src/common/outbox/outbox-relay.service.ts) ----

  /** Counter, labels: { event_type }. */
  incrementOutboxRelayPublished(eventType: string): void {
    this.getOrCreateCounter('outbox_relay_published_total', ['event_type']).inc({
      event_type: eventType,
    });
  }

  /** Counter, labels: { event_type }. */
  incrementOutboxRelayFailure(eventType: string): void {
    this.getOrCreateCounter('outbox_relay_failure_total', ['event_type']).inc({
      event_type: eventType,
    });
  }

  /** Counter, labels: { event_type }. */
  incrementOutboxRelayDeadLettered(eventType: string): void {
    this.getOrCreateCounter('outbox_relay_dead_lettered_total', ['event_type']).inc({
      event_type: eventType,
    });
  }

  /** Counter, labels: { event_type }. */
  incrementOutboxRelayRetryScheduled(eventType: string): void {
    this.getOrCreateCounter('outbox_relay_retry_scheduled_total', ['event_type']).inc({
      event_type: eventType,
    });
  }

  /** Counter, labels: { event_type }. */
  incrementOutboxRelayDlqRetrySkipped(eventType: string): void {
    this.getOrCreateCounter('outbox_relay_dlq_retry_skipped_total', ['event_type']).inc({
      event_type: eventType,
    });
  }

  /** Gauge, labels: { scope }. */
  setOutboxBacklog(scope: string, count: number): void {
    this.getOrCreateGauge('outbox_backlog', ['scope']).set({ scope }, count);
  }

  /** Gauge. */
  setOutboxDeadLetterRows(count: number): void {
    this.getOrCreateGauge('outbox_dead_letter_rows').set(count);
  }

  /** Gauge. */
  setOutboxRetryScheduledRows(count: number): void {
    this.getOrCreateGauge('outbox_retry_scheduled_rows').set(count);
  }

  /** Gauge, units: seconds. */
  setOutboxOldestUnpublishedAgeSeconds(seconds: number): void {
    this.getOrCreateGauge('outbox_oldest_unpublished_age_seconds').set(seconds);
  }

  /** Gauge, units: seconds. */
  setOutboxOldestDeadLetterAgeSeconds(seconds: number): void {
    this.getOrCreateGauge('outbox_oldest_dead_letter_age_seconds').set(seconds);
  }

  /** Histogram, units: ms. Buckets tuned for outbox flush latency. */
  recordOutboxFlushDuration(durationMs: number): void {
    this.getOrCreateHistogram('outbox_flush_duration_ms', [], [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000]).observe(
      durationMs,
    );
  }

  // ---- Outbox DLQ publisher + alerting ----

  /** Counter, labels: { event_type }. */
  incrementOutboxDlqPublished(eventType: string): void {
    this.getOrCreateCounter('outbox_dlq_published_total', ['event_type']).inc({
      event_type: eventType,
    });
  }

  /** Counter, labels: { event_type }. */
  incrementOutboxDlqPublishFailure(eventType: string): void {
    this.getOrCreateCounter('outbox_dlq_publish_failure_total', ['event_type']).inc({
      event_type: eventType,
    });
  }

  /** Gauge. Severity: 0 = none, 1 = warning, 2 = critical. */
  setOutboxRelayAlertSeverity(severity: number): void {
    this.getOrCreateGauge('outbox_relay_alert_severity').set(severity);
  }

  // ---- Circuit breaker (kafka-producer-circuit-breaker.service.ts) ----

  /**
   * Gauge, labels: { name }. `state` mirrors `CircuitBreakerState`:
   * the string enum value (`'CLOSED' | 'OPEN' | 'HALF_OPEN'`) is the
   * canonical contract (the kafka-producer circuit breaker passes the
   * enum directly), but a numeric 0/1/2 mapping is also accepted for
   * backwards compatibility with other call-sites.
   */
  setCircuitBreakerState(name: string, state: 'CLOSED' | 'OPEN' | 'HALF_OPEN' | number): void {
    this.getOrCreateGauge('circuit_breaker_state', ['name']).set(
      { name },
      typeof state === 'number' ? state : MetricsService.circuitBreakerStateToNumber(state),
    );
  }

  /** Counter, labels: { name, reason }. */
  incrementCircuitBreakerTripped(name: string, reason: string): void {
    this.getOrCreateCounter('circuit_breaker_tripped_total', ['name', 'reason']).inc({
      name,
      reason,
    });
  }

  // ---- Projection / Kafka consumers ----

  /** Gauge, labels: { consumer }. `state` mirrors `CircuitBreakerState` enum. */
  setProjectionConsumerState(consumerName: string, state: 'CLOSED' | 'OPEN' | 'HALF_OPEN' | number): void {
    this.getOrCreateGauge('projection_consumer_state', ['consumer']).set(
      { consumer: consumerName },
      typeof state === 'number' ? state : MetricsService.circuitBreakerStateToNumber(state),
    );
  }

  /** Counter. */
  incrementProjectionConsumerProcessed(value: number): void {
    this.getOrCreateCounter('projection_consumer_processed_total').inc(value);
  }

  /** Counter, labels: { consumer, reason }. */
  incrementProjectionConsumerSkipped(consumerName: string, reason: string): void {
    this.getOrCreateCounter('projection_consumer_skipped_total', ['consumer', 'reason']).inc({
      consumer: consumerName,
      reason,
    });
  }

  /** Counter, labels: { consumer }. */
  incrementProjectionConsumerFailures(consumerName: string): void {
    this.getOrCreateCounter('projection_consumer_failures_total', ['consumer']).inc({ consumer: consumerName });
  }

  /** Histogram, labels: { topic, event_type }. Buckets tuned for Kafka producer latency. */
  recordKafkaPublishDuration(topic: string, eventType: string, durationMs: number): void {
    this.getOrCreateHistogram(
      'kafka_publish_duration_ms',
      ['topic', 'event_type'],
      [5, 10, 25, 50, 100, 250, 500, 1000, 2500],
    ).observe({ topic, event_type: eventType }, durationMs);
  }

  // ---- ClickHouse audit consumer ----

  /** Counter. */
  incrementClickHouseAuditProcessed(value: number): void {
    this.getOrCreateCounter('clickhouse_audit_processed_total').inc(value);
  }

  /** Counter. */
  incrementClickHouseAuditFailed(value: number): void {
    this.getOrCreateCounter('clickhouse_audit_failed_total').inc(value);
  }

  // ---- Reconciliation (reconciliation.service.ts) ----

  /** Gauge. */
  setReconciliationBalanceDriftTotal(driftCount: number): void {
    this.getOrCreateGauge('reconciliation_balance_drift_total').set(driftCount);
  }

  /** Gauge. */
  setReconciliationBalanceCriticalTotal(criticalDriftCount: number): void {
    this.getOrCreateGauge('reconciliation_balance_critical_total').set(criticalDriftCount);
  }

  /** Gauge, labels: { window_minutes }. */
  setReconciliationTradesMismatch(windowMinutes: number, pgCount: number, readCount: number): void {
    this.getOrCreateGauge('reconciliation_trades_mismatch', ['window_minutes']).set(
      { window_minutes: String(windowMinutes) },
      Math.abs(pgCount - readCount),
    );
  }

  /** Gauge. */
  setReconciliationOutboxBacklog(unpublishedCount: number): void {
    this.getOrCreateGauge('reconciliation_outbox_backlog').set(unpublishedCount);
  }

  /** Gauge. */
  setReconciliationDlqCount(dlqCount: number): void {
    this.getOrCreateGauge('reconciliation_dlq_count').set(dlqCount);
  }

  /** Gauge, labels: { interval_sec }. */
  setReconciliationOhlcvDrift(intervalSec: number, driftPercent: number): void {
    this.getOrCreateGauge('reconciliation_ohlcv_drift', ['interval_sec']).set(
      { interval_sec: String(intervalSec) },
      driftPercent,
    );
  }

  // ---- Market read-model reconciliation ----

  /** Gauge, labels: { window_hours }. */
  setMarketReadModelTradeDrift(windowHours: number, drift: number): void {
    this.getOrCreateGauge('market_read_model_trade_drift', ['window_hours']).set(
      { window_hours: String(windowHours) },
      drift,
    );
  }

  /** Gauge, labels: { window_hours }. */
  setMarketReadModelTickerDrift(windowHours: number, drift: number): void {
    this.getOrCreateGauge('market_read_model_ticker_drift', ['window_hours']).set(
      { window_hours: String(windowHours) },
      drift,
    );
  }

  /** Gauge, labels: { window_hours }. */
  setMarketReadModelTickerStalePairs(windowHours: number, count: number): void {
    this.getOrCreateGauge('market_read_model_ticker_stale_pairs', ['window_hours']).set(
      { window_hours: String(windowHours) },
      count,
    );
  }

  /** Gauge, labels: { window_hours, interval_sec }. */
  setMarketReadModelOhlcvDrift(windowHours: number, intervalSec: number, drift: number): void {
    this.getOrCreateGauge(
      'market_read_model_ohlcv_drift',
      ['window_hours', 'interval_sec'],
    ).set({ window_hours: String(windowHours), interval_sec: String(intervalSec) }, drift);
  }

  /** Gauge, labels: { projection } ∈ { trades, tickers, ohlcv }. Units: seconds. */
  setMarketReadModelProjectionLagSeconds(projection: 'trades' | 'tickers' | 'ohlcv', lagSeconds: number): void {
    this.getOrCreateGauge('market_read_model_projection_lag_seconds', ['projection']).set(
      { projection },
      lagSeconds,
    );
  }

  /** Gauge. Severity: 0 = ok, 1 = warn, 2 = critical. */
  setMarketReadModelAlertSeverity(severity: number): void {
    this.getOrCreateGauge('market_read_model_alert_severity').set(severity);
  }

  // ===========================================================================
  // Internal: metric registration helpers
  // ===========================================================================

  /**
   * Map the string `CircuitBreakerState` enum used in outbox/circuit-breaker.ts
   * to the numeric gauge value Prometheus expects. Centralised so the mapping
   * stays in one place.
   */
  static circuitBreakerStateToNumber(state: string): number {
    switch (state) {
      case 'CLOSED':
        return CircuitBreakerStateMetric.CLOSED;
      case 'HALF_OPEN':
        return CircuitBreakerStateMetric.HALF_OPEN;
      case 'OPEN':
        return CircuitBreakerStateMetric.OPEN;
      default:
        return CircuitBreakerStateMetric.CLOSED;
    }
  }

  private getOrCreateCounter(name: string, labelNames: string[] = []): Counter {
    let counter = this.counters.get(name);
    if (!counter) {
      counter = new Counter({
        name,
        help: `${name} (auto-registered by MetricsService)`,
        labelNames,
        registers: [this.registry],
      });
      this.counters.set(name, counter);
    }
    return counter;
  }

  private getOrCreateGauge(name: string, labelNames: string[] = []): Gauge {
    let gauge = this.gauges.get(name);
    if (!gauge) {
      gauge = new Gauge({
        name,
        help: `${name} (auto-registered by MetricsService)`,
        labelNames,
        registers: [this.registry],
      });
      this.gauges.set(name, gauge);
    }
    return gauge;
  }

  private getOrCreateHistogram(
    name: string,
    labelNames: string[] = [],
    buckets: number[] = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  ): Histogram {
    let histogram = this.histograms.get(name);
    if (!histogram) {
      histogram = new Histogram({
        name,
        help: `${name} (auto-registered by MetricsService)`,
        labelNames,
        buckets,
        registers: [this.registry],
      });
      this.histograms.set(name, histogram);
    }
    return histogram;
  }
}
