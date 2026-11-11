import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, sql } from 'drizzle-orm';
import type { TransactionContext } from '@/common/types/transaction-context';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { depositMatchRequests } from '@/db/schema/blockchain';
import { getTransaction } from '@/db/transaction-context';
import type {
  DepositMatchAuditEntry,
  DepositMatchRequestRecord,
  DepositMatchRequestStatus,
} from '../../domain/contracts/deposit-match-request';
import type { DepositMatchRequestRepositoryPort } from '../../domain/ports/deposit-match-request-repository.port';

type DepositMatchRequestRow = typeof depositMatchRequests.$inferSelect;

@Injectable()
export class DepositMatchRequestRepository implements DepositMatchRequestRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async save(entity: DepositMatchRequestRecord): Promise<DepositMatchRequestRecord> {
    const [saved] = await this.db
      .insert(depositMatchRequests)
      .values({
        match_id: entity.match_id,
        tx_id: entity.tx_id,
        requested_user_id: entity.requested_user_id,
        proposer_id: entity.proposer_id,
        proposer_role: entity.proposer_role,
        approver_id: entity.approver_id,
        approver_role: entity.approver_role,
        status: entity.status,
        idempotency_key: entity.idempotency_key,
        proposed_at: entity.proposed_at,
        resolved_at: entity.resolved_at,
        audit_log: entity.audit_log,
      })
      .returning();
    if (!saved) {
      throw new Error('Failed to save deposit match request');
    }
    return this.mapRowToRecord(saved);
  }

  async findById(matchId: string): Promise<DepositMatchRequestRecord | null> {
    const rows = await this.db
      .select()
      .from(depositMatchRequests)
      .where(eq(depositMatchRequests.match_id, matchId))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findPendingByTxId(txId: string): Promise<DepositMatchRequestRecord | null> {
    const rows = await this.db
      .select()
      .from(depositMatchRequests)
      .where(
        and(
          eq(depositMatchRequests.tx_id, txId),
          eq(depositMatchRequests.status, 'PENDING'),
        ),
      )
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async findByIdempotencyKey(key: string): Promise<DepositMatchRequestRecord | null> {
    const rows = await this.db
      .select()
      .from(depositMatchRequests)
      .where(eq(depositMatchRequests.idempotency_key, key))
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async countByProposerToday(proposerId: string): Promise<number> {
    const rows = await this.db
      .select({ value: count() })
      .from(depositMatchRequests)
      .where(
        and(
          eq(depositMatchRequests.proposer_id, proposerId),
          sql`${depositMatchRequests.proposed_at} >= CURRENT_DATE`,
        ),
      );
    return Number(rows[0]?.value ?? 0);
  }

  async countByApproverToday(approverId: string): Promise<number> {
    const rows = await this.db
      .select({ value: count() })
      .from(depositMatchRequests)
      .where(
        and(
          eq(depositMatchRequests.approver_id, approverId),
          sql`${depositMatchRequests.resolved_at} >= CURRENT_DATE`,
        ),
      );
    return Number(rows[0]?.value ?? 0);
  }

  async updateStatus(
    matchId: string,
    status: DepositMatchRequestStatus,
    extra: {
      approver_id?: string;
      approver_role?: string;
      resolved_at?: Date;
      audit_log: DepositMatchAuditEntry[];
    },
  ): Promise<void> {
    await this.db
      .update(depositMatchRequests)
      .set({
        status,
        approver_id: extra.approver_id ?? null,
        approver_role: extra.approver_role ?? null,
        resolved_at: extra.resolved_at ?? null,
        audit_log: extra.audit_log,
      })
      .where(eq(depositMatchRequests.match_id, matchId));
  }

  async updateStatusWithinTransaction(
    ctx: TransactionContext,
    matchId: string,
    status: DepositMatchRequestStatus,
    extra: {
      approver_id?: string;
      approver_role?: string;
      resolved_at?: Date;
      audit_log: DepositMatchAuditEntry[];
    },
  ): Promise<void> {
    await getTransaction(ctx)
      .update(depositMatchRequests)
      .set({
        status,
        approver_id: extra.approver_id ?? null,
        approver_role: extra.approver_role ?? null,
        resolved_at: extra.resolved_at ?? null,
        audit_log: extra.audit_log,
      })
      .where(eq(depositMatchRequests.match_id, matchId));
  }

  private mapRowToRecord(row: DepositMatchRequestRow): DepositMatchRequestRecord {
    return {
      match_id: row.match_id,
      tx_id: row.tx_id,
      requested_user_id: row.requested_user_id,
      proposer_id: row.proposer_id,
      proposer_role: row.proposer_role,
      approver_id: row.approver_id ?? null,
      approver_role: row.approver_role ?? null,
      status: row.status as DepositMatchRequestStatus,
      idempotency_key: row.idempotency_key,
      proposed_at: row.proposed_at,
      resolved_at: row.resolved_at ?? null,
      audit_log: (row.audit_log ?? []) as DepositMatchAuditEntry[],
    };
  }
}
