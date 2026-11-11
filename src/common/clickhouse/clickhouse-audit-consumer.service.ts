import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, asc, isNotNull, isNull } from 'drizzle-orm';
import { MetricsService } from '@/telemetry/metrics.service';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { integrationOutbox } from '@/db/schema/outbox';
import type { IntegrationOutboxRow } from '@/db/schema/outbox-types';
import { CircuitBreaker } from '@/common/outbox/circuit-breaker';

/**
 * ClickHouse Audit Event
 * Schema from Section 9.2 of KAFKA_EVENT_BUS_SOURCE_OF_TRUTH_PLAN.md
 */
export interface ClickHouseAuditEvent {
  event_id: string;
  event_type: string;
  aggregate_type: string;
  aggregate_id: string;
  occurred_at: Date;
  producer: string;
  schema_version: number;
  correlation_id: string | null;
  partition_key: string | null;
  payload: string; // JSON string
  ingested_at: Date;
}

/**
 * Format a Date for a ClickHouse `DateTime64(3, 'UTC')` column.
 *
 * ClickHouse's JSONEachRow parser rejects the trailing `Z` of an ISO-8601
 * timestamp ("2026-11-08T04:23:00.000Z") with:
 *   Code: 27. DB::Exception: Cannot parse input: expected '"' before: 'Z',...
 *
 * The value must be sent as `YYYY-MM-DD HH:mm:ss.SSS` (UTC, no timezone
 * suffix) so the server can bind it to the DateTime64 column.
 */
function toClickHouseDateTime(value: Date): string {
  return value.toISOString().replace('T', ' ').replace('Z', '');
}

/**
 * ClickHouse Configuration
 */
export interface ClickHouseConfig {
  url: string;
  user: string;
  password: string;
  database: string;
  timeout: number;
}

/**
 * ClickHouseAuditConsumerService
 *
 * Phase 5c: ClickHouse audit consumer
 *
 * Sinks all canonical events to ClickHouse for audit/analytics.
 * Events are read from processed_integration_events and inserted into event_audit_log.
 *
 * Schema:
 * CREATE TABLE event_audit_log (
 *   event_id String,
 *   event_type LowCardinality(String),
 *   aggregate_type LowCardinality(String),
 *   aggregate_id String,
 *   occurred_at DateTime64(3, 'UTC'),
 *   producer LowCardinality(String),
 *   schema_version UInt16,
 *   correlation_id String,
 *   partition_key String,
 *   payload String,
 *   ingested_at DateTime64(3, 'UTC')
 * ) ENGINE = MergeTree PARTITION BY toYYYYMM(occurred_at)
 *   ORDER BY (event_type, aggregate_id, occurred_at, event_id);
 */
@Injectable()
export class ClickHouseAuditConsumerService {
  private readonly logger = new Logger(ClickHouseAuditConsumerService.name);
  private enabled: boolean;
  private clickhouseConfig: ClickHouseConfig | null = null;
  private readonly circuitBreaker: CircuitBreaker;

  constructor(
    @Inject(CORE_DB) private readonly db: CoreDb,
    private readonly configService: ConfigService,
    private readonly metricsService: MetricsService,
  ) {
    this.enabled = this.configService.get<string>('ANALYTICS_ENABLED') === 'true';
    this.circuitBreaker = new CircuitBreaker(
      'clickhouse-audit',
      {
        failureThreshold: 3,
        openDurationMs: 30_000,
        halfOpenMaxAttempts: 1,
      },
      this.logger,
    );
    this.initializeClickHouseConfig();
  }

  private initializeClickHouseConfig(): void {
    const url = this.configService.get<string>('CLICKHOUSE_URL');
    const user = this.configService.get<string>('CLICKHOUSE_USER');
    const password = this.configService.get<string>('CLICKHOUSE_PASSWORD');
    const database = this.configService.get<string>('CLICKHOUSE_DB');

    // CLICKHOUSE_DB has no default on purpose: the audit tables live in the
    // `analytics` database created by docker/scripts/clickhouse-init.sql.
    // Falling back to another database name would silently write to a
    // non-existent schema and fail with UNKNOWN_TABLE.
    if (url && user && database) {
      this.clickhouseConfig = {
        url,
        user,
        password: password ?? '',
        database,
        timeout: 30000,
      };
      this.logger.log(`ClickHouse configured: ${url}/${this.clickhouseConfig.database}`);
    } else {
      this.logger.warn(
        'ClickHouse not configured - analytics disabled (requires CLICKHOUSE_URL, CLICKHOUSE_USER and CLICKHOUSE_DB)',
      );
    }
  }

  /**
   * Check if ClickHouse is enabled
   */
  isEnabled(): boolean {
    return this.enabled && this.clickhouseConfig !== null;
  }

  /**
   * Process audit events - reads from integration_outbox and inserts to ClickHouse
   */
  async processAuditEvents(batchSize = 100): Promise<{ processed: number; failed: number }> {
    if (!this.isEnabled()) {
      return { processed: 0, failed: 0 };
    }

    try {
      // Get events that haven't been audited yet
      const events = await this.fetchUnauditedEvents(batchSize);
      if (events.length === 0) {
        return { processed: 0, failed: 0 };
      }

      // Transform to ClickHouse format
      const auditEvents = events.map((row) => this.transformToAuditEvent(row));

      // Insert to ClickHouse
      const result = await this.insertToClickHouse(auditEvents);

      this.logger.debug(`ClickHouse audit: processed=${result.processed} failed=${result.failed}`);
      return result;
    } catch (error) {
      this.logger.error(
        `ClickHouse audit failed: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack : undefined,
      );
      return { processed: 0, failed: 0 };
    }
  }

  /**
   * Get ClickHouse health status
   */
  async getHealth(): Promise<{ healthy: boolean; error?: string }> {
    if (!this.isEnabled()) {
      return { healthy: false, error: 'ClickHouse not enabled' };
    }

    try {
      // Simple health check - try to query system tables
      await this.queryClickHouse('SELECT 1');
      return { healthy: true };
    } catch (error) {
      return {
        healthy: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private async fetchUnauditedEvents(limit: number): Promise<IntegrationOutboxRow[]> {
    // Query events that haven't been marked as audited
    // Note: We use a simple approach - in production, track audited events in a separate table
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(integrationOutbox)
        .where(
          and(
            isNotNull(integrationOutbox.published_at),
            isNull(integrationOutbox.dead_lettered_at),
          ),
        )
        .orderBy(asc(integrationOutbox.occurred_at))
        .limit(limit);

      return rows;
    });
  }

  private transformToAuditEvent(row: IntegrationOutboxRow): ClickHouseAuditEvent {
    const payload = row.payload;
    let payloadString: string;

    if (typeof payload === 'string') {
      payloadString = payload;
    } else {
      payloadString = JSON.stringify(payload);
    }

    return {
      event_id: row.id,
      event_type: row.event_type,
      aggregate_type: row.aggregate_type,
      aggregate_id: row.aggregate_id,
      occurred_at: row.occurred_at,
      producer: 'be-cryptocurrency-trading-app',
      schema_version: row.schema_version ?? 1,
      correlation_id: row.correlation_id ?? null,
      partition_key: row.partition_key ?? null,
      payload: payloadString,
      ingested_at: new Date(),
    };
  }

  private async insertToClickHouse(
    events: ClickHouseAuditEvent[],
  ): Promise<{ processed: number; failed: number }> {
    if (!this.clickhouseConfig || events.length === 0) {
      return { processed: 0, failed: 0 };
    }

    // JSONEachRow: each row is a valid JSON object on its own line.
    // This eliminates SQL injection risk by separating data from query.
    const body = events
      .map((e) =>
        JSON.stringify({
          event_id: e.event_id,
          event_type: e.event_type,
          aggregate_type: e.aggregate_type,
          aggregate_id: e.aggregate_id,
          occurred_at: toClickHouseDateTime(e.occurred_at),
          producer: e.producer,
          schema_version: e.schema_version,
          correlation_id: e.correlation_id,
          partition_key: e.partition_key,
          payload: e.payload,
          ingested_at: toClickHouseDateTime(e.ingested_at),
        }),
      )
      .join('\n');

    const query = `INSERT INTO ${this.clickhouseConfig.database}.event_audit_log FORMAT JSONEachRow`;

    try {
      await this.queryClickHouse(query, body);
      this.circuitBreaker.recordSuccess();
      this.metricsService.incrementClickHouseAuditProcessed(events.length);
      return { processed: events.length, failed: 0 };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // Node's fetch() wraps low-level socket errors in a generic TypeError
      // whose message is just "fetch failed". The real reason (ECONNREFUSED,
      // ETIMEDOUT, DNS failure, ...) lives in `error.cause`, so it has to be
      // surfaced explicitly — otherwise the log gives no clue why the
      // connection to ClickHouse failed.
      //
      // `Error.cause` is only typed from ES2022 onwards and this project
      // targets ES2021, so the property is read through a local type guard
      // instead of widening the global lib for a single call site.
      const cause =
        error instanceof Error && 'cause' in error && error.cause
          ? String(error.cause)
          : '';
      // The scheduler polls every 10s. When ClickHouse is down or
      // misconfigured, logging the full stack on every cycle floods the log
      // (100 failed events per tick). Only the FIRST failure of a streak is
      // logged as an error; the following ones are downgraded to a warning
      // until a successful insert resets the streak.
      const isFirstFailure = this.circuitBreaker.getMetrics().failures === 0;
      this.circuitBreaker.recordFailure();

      if (isFirstFailure) {
        this.logger.error(
          `ClickHouse insert failed: ${message}${cause ? ` (cause: ${cause})` : ''}`,
          error instanceof Error ? error.stack : undefined,
        );
      } else {
        this.logger.warn(
          `ClickHouse insert failed (failure #${this.circuitBreaker.getMetrics().failures}, error suppressed): ${message}${cause ? ` (cause: ${cause})` : ''}`,
        );
      }

      this.metricsService.incrementClickHouseAuditFailed(events.length);
      return { processed: 0, failed: events.length };
    }
  }

  /**
   * Execute a ClickHouse query over the HTTP interface.
   *
   * The database is selected via the `X-ClickHouse-Database` header. ClickHouse's
   * HTTP interface has NO `default_database` query parameter — passing one makes
   * the server reject the request with:
   *   Code: 115. DB::Exception: Setting default_database is neither a builtin
   *   setting nor started with the prefix 'SQL_' ... (UNKNOWN_SETTING)
   *
   * Two request shapes are used:
   * - SELECT (no body): the query goes into the `query` URL parameter.
   * - INSERT ... FORMAT JSONEachRow (body present): the query goes into the
   *   `query` URL parameter and the JSONEachRow payload goes into the body.
   */
  private async queryClickHouse(query: string, body?: string): Promise<unknown> {
    if (!this.clickhouseConfig) {
      throw new Error('ClickHouse not configured');
    }

    const { url, user, password, database } = this.clickhouseConfig;
    const auth = Buffer.from(`${user}:${password}`).toString('base64');

    const endpoint = `${url}/?query=${encodeURIComponent(query)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain',
        Authorization: `Basic ${auth}`,
        'X-ClickHouse-Database': database,
      },
      // When no payload is supplied the query itself is the body; for
      // FORMAT JSONEachRow inserts the body holds the rows and the query
      // travels in the URL parameter.
      body: body ?? query,
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`ClickHouse query failed: ${response.status} ${text}`);
    }

    // ClickHouse returns an EMPTY body for INSERT ... FORMAT JSONEachRow
    // (and for DDL/ALTER). Calling response.json() on it throws
    // "Unexpected end of JSON input" and would make every insert fail even
    // though the server accepted the rows.
    const text = await response.text();
    if (text.trim() === '') {
      return null;
    }

    return JSON.parse(text);
  }
}
