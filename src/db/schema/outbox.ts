import { sql } from 'drizzle-orm';
import {
  bigint,
  char,
  index,
  integer,
  json,
  pgTable,
  text,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { timestamp6 } from './column-helpers';

export const integrationOutbox = pgTable(
  'integration_outbox',
  {
    id: char('id', { length: 36 }).primaryKey(),
    aggregate_type: varchar('aggregate_type', { length: 64 }).notNull(),
    aggregate_id: varchar('aggregate_id', { length: 64 }).notNull(),
    event_type: varchar('event_type', { length: 128 }).notNull(),
    payload: json('payload').notNull(),
    occurred_at: timestamp6('occurred_at').notNull().defaultNow(),
    published_at: timestamp6('published_at'),
    dedupe_key: varchar('dedupe_key', { length: 191 }),
    schema_version: integer('schema_version').notNull().default(1),
    correlation_id: varchar('correlation_id', { length: 191 }),
    causation_id: varchar('causation_id', { length: 191 }),
    partition_key: varchar('partition_key', { length: 191 }),
    kafka_topic: varchar('kafka_topic', { length: 191 }),
    kafka_partition: integer('kafka_partition'),
    kafka_offset: bigint('kafka_offset', { mode: 'number' }),
    kafka_published_at: timestamp6('kafka_published_at'),
    publish_attempts: integer('publish_attempts').notNull().default(0),
    last_publish_error: text('last_publish_error'),
    next_retry_at: timestamp6('next_retry_at'),
    dead_lettered_at: timestamp6('dead_lettered_at'),
    dlq_retry_count: integer('dlq_retry_count').notNull().default(0),
  },
  (table) => ({
    uq_integration_outbox_dedupe_key: uniqueIndex('uq_integration_outbox_dedupe_key').on(
      table.dedupe_key,
    ),
    idx_integration_outbox_unpublished: index('idx_integration_outbox_unpublished').on(
      table.published_at,
      table.occurred_at,
    ),
    idx_integration_outbox_topic_unpublished: index('idx_integration_outbox_topic_unpublished').on(
      table.kafka_topic,
      table.published_at,
      table.occurred_at,
    ),
    idx_integration_outbox_retry: index('idx_integration_outbox_retry').on(
      table.published_at,
      table.dead_lettered_at,
      table.next_retry_at,
    ),
  }),
);

export const processedIntegrationEvents = pgTable(
  'processed_integration_events',
  {
    id: char('id', { length: 36 }).primaryKey().default(sql`gen_random_uuid()::text`),
    consumer_name: varchar('consumer_name', { length: 128 }).notNull(),
    event_id: char('event_id', { length: 36 }).notNull(),
    event_type: varchar('event_type', { length: 128 }).notNull().default(''),
    processed_at: timestamp6('processed_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_processed_integration_events_consumer_event: uniqueIndex(
      'idx_processed_integration_events_consumer_event',
    ).on(table.consumer_name, table.event_id),
  }),
);
