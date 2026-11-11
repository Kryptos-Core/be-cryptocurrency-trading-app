import type { InferSelectModel } from 'drizzle-orm';
import { integrationOutbox } from './outbox';

/**
 * Row shape of the `integration_outbox` table as selected by Drizzle.
 *
 * Infrastructure code that only reads outbox rows uses this alias so the
 * column names stay tied to the schema definition.
 */
export type IntegrationOutboxRow = InferSelectModel<typeof integrationOutbox>;
