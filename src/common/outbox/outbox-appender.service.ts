import { Injectable } from '@nestjs/common';
import {
  buildCanonicalIntegrationEventEnvelope,
  type CanonicalIntegrationEventEnvelope,
} from '@/common/integration-events/canonical-integration-event-envelope';
import { assertMaxAggregateIdLength } from '@/common/utils/aggregate-id.util';
import { integrationOutbox } from '@/db/schema/outbox';
import type { DbExecutor } from '@/db/transaction-context';

export interface AppendIntegrationOutboxInput {
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  /** When set, duplicate command retries map to the same unique row. */
  dedupeKey?: string;
  schemaVersion?: number;
  correlationId?: string;
  causationId?: string;
  partitionKey?: string;
  kafkaTopic?: string;
  occurredAt?: Date;
}

/**
 * Minimal executor shape for raw-SQL outbox writes.
 *
 * Repositories that still run on a TypeORM `EntityManager` expose
 * `query(sql, params)`; the Drizzle adapter exposes the same signature.
 */
export interface OutboxSqlExecutor {
  query: (statement: string, params?: unknown[]) => Promise<unknown>;
}

/**
 * Writes integration outbox rows using the active transaction handle.
 *
 * The executor is either the root Drizzle database or a transaction-scoped
 * handle, so the append joins the caller's transaction and the event is
 * written atomically together with the state change that produced it.
 */
@Injectable()
export class OutboxAppender {
  private static readonly MAX_DEDUPE_KEY_LENGTH = 191;
  private static readonly MAX_VARCHAR_191_LENGTH = 191;

  async append(executor: DbExecutor, input: AppendIntegrationOutboxInput): Promise<void> {
    const envelope = this.prepare(input);

    await executor.insert(integrationOutbox).values({
      id: envelope.eventId,
      aggregate_type: input.aggregateType,
      aggregate_id: input.aggregateId,
      event_type: input.eventType,
      payload: envelope as unknown as Record<string, unknown>,
      occurred_at: new Date(envelope.occurredAt),
      published_at: null,
      dedupe_key: input.dedupeKey ?? null,
      schema_version: envelope.schemaVersion,
      correlation_id: envelope.correlationId ?? null,
      causation_id: envelope.causationId ?? null,
      partition_key: envelope.partitionKey ?? null,
      kafka_topic: input.kafkaTopic ?? null,
      kafka_partition: null,
      kafka_offset: null,
      kafka_published_at: null,
      publish_attempts: 0,
      last_publish_error: null,
    });
  }

  /**
   * Outbox write for repositories that still execute raw SQL.
   *
   * Used by contexts whose persistence layer is migrated in a later phase;
   * the row is identical to the one written by {@link append} and joins the
   * caller's transaction, so atomicity with the state change is preserved.
   */
  async appendWithSql(
    executor: OutboxSqlExecutor,
    input: AppendIntegrationOutboxInput,
  ): Promise<void> {
    const envelope = this.prepare(input);

    await executor.query(
      `INSERT INTO integration_outbox (
         id, aggregate_type, aggregate_id, event_type, payload, occurred_at,
         published_at, dedupe_key, schema_version, correlation_id, causation_id,
         partition_key, kafka_topic, kafka_partition, kafka_offset,
         kafka_published_at, publish_attempts, last_publish_error
       ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, NULL, $7, $8, $9, $10, $11, $12, NULL, NULL, NULL, 0, NULL)`,
      [
        envelope.eventId,
        input.aggregateType,
        input.aggregateId,
        input.eventType,
        JSON.stringify(envelope),
        new Date(envelope.occurredAt),
        input.dedupeKey ?? null,
        envelope.schemaVersion,
        envelope.correlationId ?? null,
        envelope.causationId ?? null,
        envelope.partitionKey ?? null,
        input.kafkaTopic ?? null,
      ],
    );
  }

  buildEnvelope<TPayload extends object>(
    input: Omit<AppendIntegrationOutboxInput, 'payload'> & { payload: TPayload },
  ): CanonicalIntegrationEventEnvelope<TPayload> {
    return buildCanonicalIntegrationEventEnvelope<TPayload>({
      eventType: input.eventType,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      payload: input.payload,
      schemaVersion: input.schemaVersion,
      correlationId: input.correlationId,
      causationId: input.causationId,
      idempotencyKey: input.dedupeKey,
      partitionKey: input.partitionKey,
      occurredAt: input.occurredAt,
    });
  }

  /**
   * Validates the column constraints and builds the canonical envelope.
   *
   * Shared by both append paths so the validation rules cannot drift.
   */
  private prepare(
    input: AppendIntegrationOutboxInput,
  ): CanonicalIntegrationEventEnvelope<Record<string, unknown>> {
    // Validate column constraints to fail fast with descriptive errors instead of DB-level truncation
    assertMaxAggregateIdLength(input.aggregateId, `${input.aggregateType}::${input.eventType}`);

    if (
      input.dedupeKey !== undefined &&
      input.dedupeKey !== null &&
      input.dedupeKey.length > OutboxAppender.MAX_DEDUPE_KEY_LENGTH
    ) {
      throw new Error(
        `dedupe_key exceeds ${OutboxAppender.MAX_DEDUPE_KEY_LENGTH} chars (got ${input.dedupeKey.length}): "${input.dedupeKey.slice(0, 80)}${input.dedupeKey.length > 80 ? '...' : ''}"`,
      );
    }

    for (const [field, value] of [
      ['correlation_id', input.correlationId],
      ['causation_id', input.causationId],
      ['partition_key', input.partitionKey],
      ['kafka_topic', input.kafkaTopic],
    ] as const) {
      if (
        value !== undefined &&
        value !== null &&
        value.length > OutboxAppender.MAX_VARCHAR_191_LENGTH
      ) {
        throw new Error(
          `${field} exceeds ${OutboxAppender.MAX_VARCHAR_191_LENGTH} chars (got ${value.length})`,
        );
      }
    }

    return this.buildEnvelope(input);
  }
}
