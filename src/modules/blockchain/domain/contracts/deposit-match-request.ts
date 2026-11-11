/**
 * Domain contract for deposit match requests.
 *
 * Replaces the former TypeORM entity so the domain layer stays free of any
 * ORM dependency (and so `src/modules/blockchain/entities/` can be deleted).
 */
export type DepositMatchRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface DepositMatchAuditEntry {
  action: 'PROPOSED' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  actor_id: string;
  actor_role: string;
  at: string;
  note?: string;
}

export interface DepositMatchRequestRecord {
  match_id: string;
  tx_id: string;
  requested_user_id: string;
  proposer_id: string;
  proposer_role: string;
  approver_id: string | null;
  approver_role: string | null;
  status: DepositMatchRequestStatus;
  idempotency_key: string;
  proposed_at: Date;
  resolved_at: Date | null;
  audit_log: DepositMatchAuditEntry[];
}
