import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ClickHouseAuditConsumerService } from './clickhouse-audit-consumer.service';

/**
 * ClickHouseAuditScheduler
 *
 * Triggers ClickHouse audit event sink on a schedule.
 * Phase 5c: every 10 seconds, read rows from integration_outbox
 * (published_at IS NOT NULL) and insert into ClickHouse event_audit_log.
 *
 * This avoids coupling @Cron onto ClickHouseAuditConsumerService itself,
 * keeping it a plain injectable service that could also be called manually
 * or from an admin API endpoint.
 */
@Injectable()
export class ClickHouseAuditScheduler {
  private readonly logger = new Logger(ClickHouseAuditScheduler.name);

  constructor(private readonly consumer: ClickHouseAuditConsumerService) {}

  /**
   * Process up to 100 unpublished events per tick.
   * Disabled automatically when ANALYTICS_ENABLED=false (consumer.isEnabled() returns false).
   */
  @Cron('*/10 * * * * *')
  async handleCron(): Promise<void> {
    if (!this.consumer.isEnabled()) {
      return;
    }

    try {
      const result = await this.consumer.processAuditEvents(100);
      if (result.processed > 0) {
        this.logger.debug(`ClickHouse audit tick: processed=${result.processed} failed=${result.failed}`);
      }
    } catch (error) {
      this.logger.error(
        `ClickHouse audit tick failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
