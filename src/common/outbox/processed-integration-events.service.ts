import { Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { processedIntegrationEvents } from '@/db/schema/outbox';
import type { DbExecutor } from '@/db/transaction-context';

@Injectable()
export class ProcessedIntegrationEventsService {
  async hasProcessed(
    executor: DbExecutor,
    consumerName: string,
    eventId: string,
  ): Promise<boolean> {
    const rows = await executor
      .select({ id: processedIntegrationEvents.id })
      .from(processedIntegrationEvents)
      .where(
        and(
          eq(processedIntegrationEvents.consumer_name, consumerName),
          eq(processedIntegrationEvents.event_id, eventId),
        ),
      )
      .limit(1);

    return rows.length > 0;
  }

  async markProcessed(
    executor: DbExecutor,
    consumerName: string,
    eventId: string,
    eventType: string,
  ): Promise<void> {
    // `onConflictDoNothing` makes a duplicate delivery a no-op instead of an
    // error — the unique index on (consumer_name, event_id) is the guard.
    await executor
      .insert(processedIntegrationEvents)
      .values({
        consumer_name: consumerName,
        event_id: eventId,
        event_type: eventType,
      })
      .onConflictDoNothing();
  }

  async runOnce<T>(
    executor: DbExecutor,
    consumerName: string,
    eventId: string,
    eventType: string,
    callback: () => Promise<T>,
  ): Promise<{ skipped: boolean; result?: T }> {
    if (await this.hasProcessed(executor, consumerName, eventId)) {
      return { skipped: true };
    }

    const result = await callback();
    await this.markProcessed(executor, consumerName, eventId, eventType);
    return { skipped: false, result };
  }
}
