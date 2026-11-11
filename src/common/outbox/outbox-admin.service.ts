import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, min } from 'drizzle-orm';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { integrationOutbox } from '@/db/schema/outbox';
import type { IntegrationOutboxRow } from '@/db/schema/outbox-types';
import { SystemConfigService } from '@/modules/system-config/system-config.service';
import { OutboxRelayAlertSeverity } from './outbox-alerting.constants';
import { OutboxReplayAuditService } from './outbox-replay-audit.service';
import type {
  OutboxReplayAuditRecord,
  OutboxReplayAuditRowSnapshot,
} from './outbox-replay-audit.service';

export type OutboxDeadLetterListItem = {
  id: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  occurredAt: string;
  publishAttempts: number;
  lastPublishError: string | null;
  nextRetryAt: string | null;
  deadLetteredAt: string | null;
  correlationId: string | null;
  causationId: string | null;
  partitionKey: string | null;
  kafkaTopic: string | null;
};

export type OutboxRelayHealthSummary = {
  unpublishedBacklog: number;
  deadLetterRows: number;
  retryScheduledRows: number;
  oldestUnpublishedAt: string | null;
  oldestDeadLetterAt: string | null;
  oldestUnpublishedAgeSeconds: number;
  oldestDeadLetterAgeSeconds: number;
  thresholds: {
    warning: {
      maxDeadLetterRows: number;
      maxOldestUnpublishedAgeSeconds: number;
      maxOldestDeadLetterAgeSeconds: number;
    };
    critical: {
      maxDeadLetterRows: number;
      maxOldestUnpublishedAgeSeconds: number;
      maxOldestDeadLetterAgeSeconds: number;
    };
  };
  alerts: {
    deadLetterRowsExceeded: boolean;
    oldestUnpublishedAgeExceeded: boolean;
    oldestDeadLetterAgeExceeded: boolean;
    deadLetterRowsCritical: boolean;
    oldestUnpublishedAgeCritical: boolean;
    oldestDeadLetterAgeCritical: boolean;
    severity: OutboxRelayAlertSeverity;
    degraded: boolean;
  };
};

export type OutboxRequeueContext = {
  actorUserId: string;
  actorRole: string;
  reason?: string | null;
};

export type OutboxPurgeAbandonedResult = {
  deletedCount: number;
  auditId: string;
  auditOutputFile: string;
};

/** Lower bound for "has a dead-letter timestamp", mirroring the previous `MoreThan(epoch)` filter. */
const DEAD_LETTER_EPOCH = new Date('1970-01-01T00:00:00.000Z');

@Injectable()
export class OutboxAdminService {
  private readonly maxAttempts: number;

  constructor(
    @Inject(CORE_DB) private readonly db: CoreDb,
    private readonly configService: ConfigService,
    private readonly systemConfigService: SystemConfigService,
    private readonly outboxReplayAuditService: OutboxReplayAuditService,
  ) {
    this.maxAttempts = Math.max(
      1,
      Number(this.configService.get<string>('EVENT_OUTBOX_MAX_ATTEMPTS') ?? '5'),
    );
  }

  async listDeadLetterRows(limit = 100): Promise<OutboxDeadLetterListItem[]> {
    const rows = await this.db
      .select()
      .from(integrationOutbox)
      .where(
        and(
          isNull(integrationOutbox.published_at),
          isNotNull(integrationOutbox.dead_lettered_at),
          gt(integrationOutbox.dead_lettered_at, DEAD_LETTER_EPOCH),
        ),
      )
      .orderBy(desc(integrationOutbox.dead_lettered_at), desc(integrationOutbox.occurred_at))
      .limit(Math.max(1, Math.min(limit, 500)));

    return rows.map((row) => this.toDeadLetterListItem(row));
  }

  async requeueDeadLetterRow(
    id: string,
    context: OutboxRequeueContext,
  ): Promise<{ id: string; requeued: boolean; auditId: string; auditOutputFile: string }> {
    const selectedRows = await this.db
      .select()
      .from(integrationOutbox)
      .where(
        and(
          eq(integrationOutbox.id, id),
          isNull(integrationOutbox.published_at),
          isNotNull(integrationOutbox.dead_lettered_at),
          gt(integrationOutbox.dead_lettered_at, DEAD_LETTER_EPOCH),
        ),
      )
      .limit(1);
    const selectedRow = selectedRows[0];

    const updated = await this.db
      .update(integrationOutbox)
      .set({
        dead_lettered_at: null,
        next_retry_at: null,
        last_publish_error: null,
      })
      .where(
        and(
          eq(integrationOutbox.id, id),
          isNull(integrationOutbox.published_at),
          isNotNull(integrationOutbox.dead_lettered_at),
        ),
      )
      .returning({ id: integrationOutbox.id });

    const requeued = updated.length > 0;
    const audit = await this.outboxReplayAuditService.record({
      action: 'requeue_one',
      actorUserId: context.actorUserId,
      actorRole: context.actorRole,
      reason: this.normalizeReason(context.reason),
      targetRowId: id,
      requestedLimit: null,
      selectedRowCount: selectedRow ? 1 : 0,
      requeuedRowCount: requeued ? 1 : 0,
      rowSnapshots: selectedRow ? [this.toReplaySnapshot(selectedRow)] : [],
    });

    return { id, requeued, auditId: audit.auditId, auditOutputFile: audit.outputFile };
  }

  async requeueAllDeadLetterRows(
    limit = 100,
    context: OutboxRequeueContext,
  ): Promise<{ requested: number; requeued: number; auditId: string; auditOutputFile: string }> {
    const boundedLimit = Math.max(1, Math.min(limit, 500));
    const rows = await this.db
      .select()
      .from(integrationOutbox)
      .where(
        and(
          isNull(integrationOutbox.published_at),
          isNotNull(integrationOutbox.dead_lettered_at),
          gt(integrationOutbox.dead_lettered_at, DEAD_LETTER_EPOCH),
        ),
      )
      .orderBy(desc(integrationOutbox.dead_lettered_at))
      .limit(boundedLimit);

    if (rows.length === 0) {
      const audit = await this.outboxReplayAuditService.record({
        action: 'requeue_bulk',
        actorUserId: context.actorUserId,
        actorRole: context.actorRole,
        reason: this.normalizeReason(context.reason),
        targetRowId: null,
        requestedLimit: boundedLimit,
        selectedRowCount: 0,
        requeuedRowCount: 0,
        rowSnapshots: [],
      });

      return {
        requested: 0,
        requeued: 0,
        auditId: audit.auditId,
        auditOutputFile: audit.outputFile,
      };
    }

    const ids = rows.map((row) => row.id);
    const updated = await this.db
      .update(integrationOutbox)
      .set({
        dead_lettered_at: null,
        next_retry_at: null,
        last_publish_error: null,
      })
      .where(
        and(
          inArray(integrationOutbox.id, ids),
          isNull(integrationOutbox.published_at),
          isNotNull(integrationOutbox.dead_lettered_at),
        ),
      )
      .returning({ id: integrationOutbox.id });

    const requeued = updated.length;
    const audit = await this.outboxReplayAuditService.record({
      action: 'requeue_bulk',
      actorUserId: context.actorUserId,
      actorRole: context.actorRole,
      reason: this.normalizeReason(context.reason),
      targetRowId: null,
      requestedLimit: boundedLimit,
      selectedRowCount: ids.length,
      requeuedRowCount: requeued,
      rowSnapshots: rows.map((row) => this.toReplaySnapshot(row)),
    });

    return {
      requested: ids.length,
      requeued,
      auditId: audit.auditId,
      auditOutputFile: audit.outputFile,
    };
  }

  async listReplayAudits(limit = 20): Promise<OutboxReplayAuditRecord[]> {
    return this.outboxReplayAuditService.list(limit);
  }

  /**
   * Purges unpublished outbox rows that have exceeded max retry attempts and are older than
   * the specified threshold. This handles the case where noop driver or misconfiguration
   * left messages in an unrecoverable state without ever being dead-lettered.
   */
  async purgeAbandonedMessages(
    maxAgeSeconds: number,
    context: OutboxRequeueContext,
  ): Promise<OutboxPurgeAbandonedResult> {
    const cutoff = new Date(Date.now() - maxAgeSeconds * 1000);

    const rows = await this.db
      .select()
      .from(integrationOutbox)
      .where(isNull(integrationOutbox.published_at))
      .orderBy(asc(integrationOutbox.occurred_at));

    const toDelete = rows.filter(
      (row) => row.occurred_at <= cutoff && (row.publish_attempts ?? 0) >= this.maxAttempts,
    );

    if (toDelete.length === 0) {
      const audit = await this.outboxReplayAuditService.record({
        action: 'purge_abandoned',
        actorUserId: context.actorUserId,
        actorRole: context.actorRole,
        reason: this.normalizeReason(context.reason),
        targetRowId: null,
        requestedLimit: null,
        selectedRowCount: 0,
        requeuedRowCount: 0,
        rowSnapshots: [],
      });
      return { deletedCount: 0, auditId: audit.auditId, auditOutputFile: audit.outputFile };
    }

    const ids = toDelete.map((r) => r.id);
    const deleted = await this.db
      .delete(integrationOutbox)
      .where(inArray(integrationOutbox.id, ids))
      .returning({ id: integrationOutbox.id });

    const audit = await this.outboxReplayAuditService.record({
      action: 'purge_abandoned',
      actorUserId: context.actorUserId,
      actorRole: context.actorRole,
      reason: this.normalizeReason(context.reason),
      targetRowId: null,
      requestedLimit: null,
      selectedRowCount: toDelete.length,
      requeuedRowCount: deleted.length,
      rowSnapshots: toDelete.map((row) => this.toReplaySnapshot(row)),
    });

    return {
      deletedCount: deleted.length,
      auditId: audit.auditId,
      auditOutputFile: audit.outputFile,
    };
  }

  async getRelayHealth(): Promise<OutboxRelayHealthSummary> {
    const [
      unpublishedBacklogRows,
      deadLetterRowsResult,
      retryScheduledRowsResult,
      oldestUnpublishedRows,
      oldestDeadLetterRows,
      warningMaxDeadLetterRows,
      warningMaxOldestUnpublishedAgeSeconds,
      warningMaxOldestDeadLetterAgeSeconds,
      criticalMaxDeadLetterRows,
      criticalMaxOldestUnpublishedAgeSeconds,
      criticalMaxOldestDeadLetterAgeSeconds,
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
            gt(integrationOutbox.dead_lettered_at, DEAD_LETTER_EPOCH),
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
            gt(integrationOutbox.dead_lettered_at, DEAD_LETTER_EPOCH),
          ),
        ),
      this.resolveThreshold('EVENT_OUTBOX_ALERT_MAX_DEAD_LETTER_ROWS', 0),
      this.resolveThreshold('EVENT_OUTBOX_ALERT_MAX_OLDEST_UNPUBLISHED_AGE_SECONDS', 300),
      this.resolveThreshold('EVENT_OUTBOX_ALERT_MAX_OLDEST_DEAD_LETTER_AGE_SECONDS', 60),
      this.resolveThreshold('EVENT_OUTBOX_ALERT_CRITICAL_MAX_DEAD_LETTER_ROWS', 10),
      this.resolveThreshold('EVENT_OUTBOX_ALERT_CRITICAL_MAX_OLDEST_UNPUBLISHED_AGE_SECONDS', 1800),
      this.resolveThreshold('EVENT_OUTBOX_ALERT_CRITICAL_MAX_OLDEST_DEAD_LETTER_AGE_SECONDS', 600),
    ]);

    const unpublishedBacklog = unpublishedBacklogRows[0]?.value ?? 0;
    const deadLetterRows = deadLetterRowsResult[0]?.value ?? 0;
    const retryScheduledRows = retryScheduledRowsResult[0]?.value ?? 0;

    const nowMs = Date.now();
    const oldestUnpublishedAt = oldestUnpublishedRows[0]?.occurred_at ?? null;
    const oldestDeadLetterAt = oldestDeadLetterRows[0]?.dead_lettered_at ?? null;
    const oldestUnpublishedAgeSeconds = this.computeAgeSeconds(oldestUnpublishedAt, nowMs);
    const oldestDeadLetterAgeSeconds = this.computeAgeSeconds(oldestDeadLetterAt, nowMs);

    const deadLetterRowsExceeded = deadLetterRows > warningMaxDeadLetterRows;
    const oldestUnpublishedAgeExceeded =
      oldestUnpublishedAgeSeconds > warningMaxOldestUnpublishedAgeSeconds;
    const oldestDeadLetterAgeExceeded =
      oldestDeadLetterAgeSeconds > warningMaxOldestDeadLetterAgeSeconds;

    const deadLetterRowsCritical = deadLetterRows > criticalMaxDeadLetterRows;
    const oldestUnpublishedAgeCritical =
      oldestUnpublishedAgeSeconds > criticalMaxOldestUnpublishedAgeSeconds;
    const oldestDeadLetterAgeCritical =
      oldestDeadLetterAgeSeconds > criticalMaxOldestDeadLetterAgeSeconds;

    const severity: OutboxRelayAlertSeverity =
      deadLetterRowsCritical || oldestUnpublishedAgeCritical || oldestDeadLetterAgeCritical
        ? 'critical'
        : deadLetterRowsExceeded || oldestUnpublishedAgeExceeded || oldestDeadLetterAgeExceeded
          ? 'warning'
          : 'none';

    return {
      unpublishedBacklog,
      deadLetterRows,
      retryScheduledRows,
      oldestUnpublishedAt: oldestUnpublishedAt?.toISOString() ?? null,
      oldestDeadLetterAt: oldestDeadLetterAt?.toISOString() ?? null,
      oldestUnpublishedAgeSeconds,
      oldestDeadLetterAgeSeconds,
      thresholds: {
        warning: {
          maxDeadLetterRows: warningMaxDeadLetterRows,
          maxOldestUnpublishedAgeSeconds: warningMaxOldestUnpublishedAgeSeconds,
          maxOldestDeadLetterAgeSeconds: warningMaxOldestDeadLetterAgeSeconds,
        },
        critical: {
          maxDeadLetterRows: criticalMaxDeadLetterRows,
          maxOldestUnpublishedAgeSeconds: criticalMaxOldestUnpublishedAgeSeconds,
          maxOldestDeadLetterAgeSeconds: criticalMaxOldestDeadLetterAgeSeconds,
        },
      },
      alerts: {
        deadLetterRowsExceeded,
        oldestUnpublishedAgeExceeded,
        oldestDeadLetterAgeExceeded,
        deadLetterRowsCritical,
        oldestUnpublishedAgeCritical,
        oldestDeadLetterAgeCritical,
        severity,
        degraded: severity !== 'none',
      },
    };
  }

  private normalizeReason(reason: string | null | undefined): string | null {
    const trimmed = String(reason ?? '').trim();
    return trimmed.length > 0 ? trimmed.slice(0, 500) : null;
  }

  private async resolveThreshold(key: string, fallback: number): Promise<number> {
    const fromRuntime = await this.systemConfigService.get<string>(key);
    const fromEnv = this.configService.get<string>(key);
    const parsed = Number(fromRuntime ?? fromEnv ?? String(fallback));
    if (!Number.isFinite(parsed) || parsed < 0) {
      return fallback;
    }
    return parsed;
  }

  private computeAgeSeconds(value: Date | null | undefined, nowMs: number): number {
    if (!value) {
      return 0;
    }

    const ageMs = Math.max(nowMs - value.getTime(), 0);
    return Math.floor(ageMs / 1000);
  }

  private toReplaySnapshot(row: IntegrationOutboxRow): OutboxReplayAuditRowSnapshot {
    return {
      id: row.id,
      eventType: row.event_type,
      kafkaTopic: row.kafka_topic ?? null,
      publishAttempts: row.publish_attempts ?? 0,
      lastPublishError: row.last_publish_error ?? null,
      deadLetteredAt: row.dead_lettered_at?.toISOString() ?? null,
    };
  }

  private toDeadLetterListItem(row: IntegrationOutboxRow): OutboxDeadLetterListItem {
    return {
      id: row.id,
      aggregateType: row.aggregate_type,
      aggregateId: row.aggregate_id,
      eventType: row.event_type,
      occurredAt: row.occurred_at.toISOString(),
      publishAttempts: row.publish_attempts ?? 0,
      lastPublishError: row.last_publish_error ?? null,
      nextRetryAt: row.next_retry_at?.toISOString() ?? null,
      deadLetteredAt: row.dead_lettered_at?.toISOString() ?? null,
      correlationId: row.correlation_id ?? null,
      causationId: row.causation_id ?? null,
      partitionKey: row.partition_key ?? null,
      kafkaTopic: row.kafka_topic ?? null,
    };
  }
}
