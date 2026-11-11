import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { trace } from '@opentelemetry/api';
import { and, asc, count, eq, isNull, isNotNull, min, sql } from 'drizzle-orm';
import { RedisService } from '@/common/services/redis.service';
import { withDistributedLock } from '@/common/utils/redis-distributed-lock';
import { MetricsService } from '@/telemetry/metrics.service';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { integrationOutbox } from '@/db/schema/outbox';
import type { IntegrationOutboxRow } from '@/db/schema/outbox-types';
import type { DbTransaction } from '@/db/transaction-context';
import { OUTBOX_DLQ_PUBLISHER, OUTBOX_EVENT_PUBLISHER } from './outbox.constants';
import type { OutboxEventPublisher } from './outbox-event-publisher.port';
import { OutboxDlqPublisher } from './kafka-outbox-dlq-publisher.service';
import { OutboxIntegrationSyncService } from './outbox-integration-sync.service';
import { OUTBOX_RELAY_SUPPORTED_EVENT_TYPES } from './outbox-relay-supported-event-types';

const OUTBOX_RELAY_LOCK_KEY = 'outbox:relay:lock';
const OUTBOX_RELAY_LOCK_TTL_SECONDS = 45;
const MAX_ROWS_PER_FLUSH = 50;
const DEAD_LETTER_RETRY_PER_FLUSH = 3;

class OutboxRelayRowFailure extends Error {
  constructor(
    readonly row: IntegrationOutboxRow,
    readonly causeError: Error,
  ) {
    super(causeError.message);
    this.name = 'OutboxRelayRowFailure';
  }
}

@Injectable()
export class OutboxRelayService {
  private readonly logger = new Logger(OutboxRelayService.name);
  private readonly maxAttempts: number;
  private readonly retryBaseMs: number;
  private readonly dlqMaxRetries: number;
  private readonly deadLetterRetryPerFlush: number;

  constructor(
    @Inject(CORE_DB) private readonly db: CoreDb,
    private readonly redisService: RedisService,
    private readonly integrationSync: OutboxIntegrationSyncService,
    private readonly configService: ConfigService,
    @Inject(OUTBOX_EVENT_PUBLISHER)
    private readonly outboxPublisher: OutboxEventPublisher,
    private readonly metricsService: MetricsService,
    @Inject(OUTBOX_DLQ_PUBLISHER)
    private readonly dlqPublisher: OutboxDlqPublisher,
  ) {
    this.maxAttempts = Math.max(
      1,
      Number(this.configService.get<string>('EVENT_OUTBOX_MAX_ATTEMPTS') ?? '5'),
    );
    this.retryBaseMs = Math.max(
      100,
      Number(this.configService.get<string>('EVENT_OUTBOX_RETRY_BASE_MS') ?? '1000'),
    );
    // Bounded DLQ retry cap. Combined with `dlq_retry_count` on each row,
    // guarantees a poisoned message can be auto-retried at most this many times.
    this.dlqMaxRetries = Math.max(
      0,
      Number(this.configService.get<string>('EVENT_OUTBOX_DLQ_MAX_RETRIES') ?? '3'),
    );
    this.deadLetterRetryPerFlush = Math.max(
      0,
      Number(
        this.configService.get<string>('EVENT_OUTBOX_DEAD_LETTER_RETRY_PER_FLUSH') ?? String(DEAD_LETTER_RETRY_PER_FLUSH),
      ),
    );
  }

  async flushOnce(): Promise<{ published: number }> {
    const tracer = trace.getTracer('be-cryptocurrency-trading-app');
    const startMs = Date.now();
    let published = 0;
    await withDistributedLock(
      this.redisService,
      {
        lockKey: OUTBOX_RELAY_LOCK_KEY,
        ttlSeconds: OUTBOX_RELAY_LOCK_TTL_SECONDS,
        callerName: 'OutboxRelay',
      },
      async () => {
        published = await tracer.startActiveSpan('OutboxRelay.flushOnce', async (span) => {
          try {
            span.setAttribute('outbox.lock_ttl_seconds', OUTBOX_RELAY_LOCK_TTL_SECONDS);
            span.setAttribute('outbox.max_rows_per_flush', MAX_ROWS_PER_FLUSH);

            for (let i = 0; i < MAX_ROWS_PER_FLUSH; i++) {
              try {
                const step = await this.db.transaction(async (tx) => {
                  const now = new Date();
                  const rows = await this.lockNextRow(tx, now);
                  if (rows.length === 0) {
                    return 0;
                  }

                  const row = rows[0];
                  const attempts = (row.publish_attempts ?? 0) + 1;

                  try {
                    await this.integrationSync.dispatchRow(tx, row);
                    const publishResult = await this.outboxPublisher.publish({
                      id: row.id,
                      eventType: row.event_type,
                      aggregateType: row.aggregate_type,
                      aggregateId: row.aggregate_id,
                      payload: row.payload,
                      schemaVersion: row.schema_version ?? 1,
                      correlationId: row.correlation_id,
                      causationId: row.causation_id,
                      partitionKey: row.partition_key,
                      kafkaTopic: row.kafka_topic,
                    });

                    await tx
                      .update(integrationOutbox)
                      .set({
                        publish_attempts: attempts,
                        last_publish_error: null,
                        kafka_partition:
                          publishResult?.kafkaPartition ?? row.kafka_partition ?? null,
                        kafka_offset: this.resolveKafkaOffset(
                          publishResult?.kafkaOffset,
                          row.kafka_offset,
                        ),
                        kafka_published_at:
                          publishResult?.publishedAt ?? row.kafka_published_at ?? new Date(),
                        next_retry_at: null,
                        dead_lettered_at: null,
                        published_at: new Date(),
                      })
                      .where(eq(integrationOutbox.id, row.id));
                    this.metricsService.incrementOutboxRelayPublished(row.event_type);
                  } catch (err) {
                    throw new OutboxRelayRowFailure({ ...row, publish_attempts: attempts }, err as Error);
                  }

                  return 1;
                });

                if (step === 0) {
                  break;
                }
                published += step;
              } catch (err) {
                if (err instanceof OutboxRelayRowFailure) {
                  const error = err.causeError;
                  const deadLettered = this.applyFailureMetadata(err.row, error);
                  await this.persistFailureState(err.row);

                  if (deadLettered) {
                    await this.publishToDlq(err.row, error);
                  }

                  this.logger.error(
                    `Outbox sync/publish failed id=${err.row.id} event_type=${err.row.event_type}: ${error.message}`,
                    error.stack,
                  );
                  break;
                }

                this.logger.error(
                  `Outbox relay iteration aborted: ${(err as Error).message}`,
                  (err as Error).stack,
                );
                break;
              }
            }

            span.setAttribute('outbox.rows_published', published);
            return published;
          } finally {
            span.end();
          }
        });
      },
      this.logger,
    );
    await this.updateOperationalMetrics();

    let deadLetterRetried = 0;
    let deadLetterSkipped = 0;
    if (published > 0) {
      for (let i = 0; i < this.deadLetterRetryPerFlush; i++) {
        const candidate = await this.findOldestDeadLetterRow();
        if (!candidate) break;
        if ((candidate.dlq_retry_count ?? 0) >= this.dlqMaxRetries) {
          // Bounded retry: this row has already exhausted its DLQ retry budget.
          // Track and skip rather than resetting indefinitely. Operators can
          // replay via the outbox admin endpoints once the root cause is fixed.
          this.metricsService.incrementOutboxRelayDlqRetrySkipped(candidate.event_type);
          this.logger.warn(
            `Outbox dead-letter row ${candidate.id} (event_type=${candidate.event_type}) ` +
              `exhausted DLQ retries (${candidate.dlq_retry_count ?? 0}/${this.dlqMaxRetries}). ` +
              `Manual replay required via /admin/outbox endpoints.`,
          );
          deadLetterSkipped++;
          break;
        }
        const reset = await this.resetDeadLetterRow(candidate.id);
        if (reset) {
          this.logger.log(
            `Outbox dead-letter row reset and queued for retry: ` +
              `id=${candidate.id} event_type=${candidate.event_type} ` +
              `dlq_retry_count=${candidate.dlq_retry_count ?? 0}/${this.dlqMaxRetries}`,
          );
          deadLetterRetried++;
        }
      }
    }

    if (deadLetterRetried > 0 || deadLetterSkipped > 0) {
      await this.updateOperationalMetrics();
    }

    const durationMs = Date.now() - startMs;
    this.metricsService.recordOutboxFlushDuration(durationMs);

    return { published };
  }

  /**
   * Claim the next publishable outbox row using `FOR UPDATE SKIP LOCKED` so
   * concurrent relay workers never block on each other.
   *
   * Raw SQL is used deliberately: Drizzle's query builder has no first-class
   * `SKIP LOCKED` support, and the locking semantics are load-bearing here.
   */
  private async lockNextRow(tx: DbTransaction, now: Date): Promise<IntegrationOutboxRow[]> {
    const result = await tx.execute<IntegrationOutboxRow>(sql`
      SELECT *
      FROM ${integrationOutbox}
      WHERE published_at IS NULL
        AND dead_lettered_at IS NULL
        AND (next_retry_at IS NULL OR next_retry_at <= ${now})
        AND event_type = ANY(${sql.raw(`ARRAY[${OUTBOX_RELAY_SUPPORTED_EVENT_TYPES.map((t) => `'${t}'`).join(',')}]`)})
      ORDER BY occurred_at ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `);
    return result.rows;
  }

  /**
   * Apply failure metadata to a row after a publish/sync failure.
   * @returns true if the row was moved to dead-letter state
   */
  private applyFailureMetadata(row: IntegrationOutboxRow, error: Error): boolean {
    row.last_publish_error = error.message;
    this.metricsService.incrementOutboxRelayFailure(row.event_type);

    if (row.publish_attempts >= this.maxAttempts) {
      row.dead_lettered_at = new Date();
      row.next_retry_at = null;
      this.metricsService.incrementOutboxRelayDeadLettered(row.event_type);
      return true;
    }

    row.dead_lettered_at = null;
    row.next_retry_at = new Date(Date.now() + this.computeRetryDelayMs(row.publish_attempts));
    this.metricsService.incrementOutboxRelayRetryScheduled(row.event_type);
    return false;
  }

  /**
   * Publish a dead-lettered row to the Kafka DLQ topic.
   * Errors are logged but never re-thrown — DLQ publish failure must not
   * block the normal relay loop.
   */
  private async publishToDlq(row: IntegrationOutboxRow, error: Error): Promise<void> {
    try {
      await this.dlqPublisher.publishDlq(row, error);
    } catch (dlqError) {
      this.logger.error(
        `DLQ publish failed for row=${row.id} event_type=${row.event_type}: ${(dlqError as Error).message}`,
      );
    }
  }

  private async persistFailureState(row: IntegrationOutboxRow): Promise<void> {
    try {
      await this.db.transaction(async (tx) => {
        await tx
          .update(integrationOutbox)
          .set({
            publish_attempts: row.publish_attempts,
            last_publish_error: row.last_publish_error,
            next_retry_at: row.next_retry_at,
            dead_lettered_at: row.dead_lettered_at,
          })
          .where(eq(integrationOutbox.id, row.id));
      });
    } catch (error) {
      this.logger.error(
        `Failed to persist outbox failure state id=${row.id} event_type=${row.event_type}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw error;
    }
  }

  /**
   * Find the oldest dead-lettered row that is eligible for retry.
   * Only returns rows where event_type is still supported.
   */
  private async findOldestDeadLetterRow(): Promise<IntegrationOutboxRow | null> {
    const rows = await this.db
      .select()
      .from(integrationOutbox)
      .where(
        and(
          isNull(integrationOutbox.published_at),
          isNotNull(integrationOutbox.dead_lettered_at),
          sql`${integrationOutbox.event_type} = ANY(${sql.raw(`ARRAY[${OUTBOX_RELAY_SUPPORTED_EVENT_TYPES.map((t) => `'${t}'`).join(',')}]`)})`,
        ),
      )
      .orderBy(asc(integrationOutbox.dead_lettered_at))
      .limit(1);
    return rows[0] ?? null;
  }

  /**
   * Reset a dead-lettered row so it re-enters the normal relay pipeline.
   * Atomically increments `dlq_retry_count` so the bounded DLQ retry loop
   * can detect rows that have already been retried the maximum number of
   * times. Returns false when nothing was changed (e.g. another worker
   * raced us to the same row, or the row has already been replayed).
   */
  private async resetDeadLetterRow(rowId: string): Promise<boolean> {
    try {
      // Use a single SQL update to atomically increment + clear dead-letter
      // metadata. The increments-and-where guards against racing with
      // concurrent replay attempts (e.g. multiple backend replicas or
      // an operator hitting the outbox admin replay endpoint simultaneously).
      const result = await this.db
        .update(integrationOutbox)
        .set({
          dead_lettered_at: null,
          next_retry_at: null,
          last_publish_error: null,
          publish_attempts: 0,
          dlq_retry_count: sql`COALESCE(${integrationOutbox.dlq_retry_count}, 0) + 1`,
        })
        .where(
          and(
            eq(integrationOutbox.id, rowId),
            isNull(integrationOutbox.published_at),
            isNotNull(integrationOutbox.dead_lettered_at),
            sql`COALESCE(${integrationOutbox.dlq_retry_count}, 0) < ${this.dlqMaxRetries}`,
          ),
        )
        .returning({ id: integrationOutbox.id });
      return result.length > 0;
    } catch (error) {
      this.logger.warn(
        `Failed to reset dead-letter row ${rowId}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }

  private async updateOperationalMetrics(): Promise<void> {
    const [
      unpublishedRows,
      deadLetterRows,
      retryScheduledRows,
      oldestUnpublishedRows,
      oldestDeadLetterRows,
    ] = await Promise.all([
      this.db
        .select({ value: count() })
        .from(integrationOutbox)
        .where(isNull(integrationOutbox.published_at)),
      this.db
        .select({ value: count() })
        .from(integrationOutbox)
        .where(
          and(
            isNull(integrationOutbox.published_at),
            isNotNull(integrationOutbox.dead_lettered_at),
          ),
        ),
      this.db
        .select({ value: count() })
        .from(integrationOutbox)
        .where(
          and(
            isNull(integrationOutbox.published_at),
            isNull(integrationOutbox.dead_lettered_at),
            isNotNull(integrationOutbox.next_retry_at),
          ),
        ),
      this.db
        .select({ occurred_at: min(integrationOutbox.occurred_at) })
        .from(integrationOutbox)
        .where(isNull(integrationOutbox.published_at)),
      this.db
        .select({ dead_lettered_at: min(integrationOutbox.dead_lettered_at) })
        .from(integrationOutbox)
        .where(
          and(
            isNull(integrationOutbox.published_at),
            isNotNull(integrationOutbox.dead_lettered_at),
          ),
        ),
    ]);

    const nowMs = Date.now();
    const oldestUnpublishedAt = oldestUnpublishedRows[0]?.occurred_at;
    const oldestDeadLetterAt = oldestDeadLetterRows[0]?.dead_lettered_at;
    const oldestUnpublishedAgeSeconds = oldestUnpublishedAt
      ? Math.floor(Math.max(nowMs - oldestUnpublishedAt.getTime(), 0) / 1000)
      : 0;
    const oldestDeadLetterAgeSeconds = oldestDeadLetterAt
      ? Math.floor(Math.max(nowMs - oldestDeadLetterAt.getTime(), 0) / 1000)
      : 0;

    this.metricsService.setOutboxBacklog('all', unpublishedRows[0]?.value ?? 0);
    this.metricsService.setOutboxDeadLetterRows(deadLetterRows[0]?.value ?? 0);
    this.metricsService.setOutboxRetryScheduledRows(retryScheduledRows[0]?.value ?? 0);
    this.metricsService.setOutboxOldestUnpublishedAgeSeconds(oldestUnpublishedAgeSeconds);
    this.metricsService.setOutboxOldestDeadLetterAgeSeconds(oldestDeadLetterAgeSeconds);
  }

  private computeRetryDelayMs(attempt: number): number {
    return this.retryBaseMs * attempt;
  }

  /**
   * The publisher reports the Kafka offset as a decimal string; the column is
   * a `bigint`, so it is normalized here before being written.
   */
  private resolveKafkaOffset(
    publishedOffset: string | null | undefined,
    currentOffset: bigint | null,
  ): bigint | null {
    if (publishedOffset == null) {
      return currentOffset;
    }
    try {
      return BigInt(publishedOffset);
    } catch {
      return currentOffset;
    }
  }
}
