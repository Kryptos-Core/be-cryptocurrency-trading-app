import type { TransactionContext } from '@/common/types/transaction-context';
import type {
  DepositMatchAuditEntry,
  DepositMatchRequestRecord,
  DepositMatchRequestStatus,
} from '../contracts/deposit-match-request';

export const DEPOSIT_MATCH_REQUEST_REPOSITORY = Symbol('DEPOSIT_MATCH_REQUEST_REPOSITORY');

export interface DepositMatchRequestRepositoryPort {
  save(entity: DepositMatchRequestRecord): Promise<DepositMatchRequestRecord>;
  findById(matchId: string): Promise<DepositMatchRequestRecord | null>;
  findPendingByTxId(txId: string): Promise<DepositMatchRequestRecord | null>;
  findByIdempotencyKey(key: string): Promise<DepositMatchRequestRecord | null>;
  countByProposerToday(proposerId: string): Promise<number>;
  countByApproverToday(approverId: string): Promise<number>;
  updateStatus(
    matchId: string,
    status: DepositMatchRequestStatus,
    extra: {
      approver_id?: string;
      approver_role?: string;
      resolved_at?: Date;
      audit_log: DepositMatchAuditEntry[];
    },
  ): Promise<void>;
  updateStatusWithinTransaction(
    ctx: TransactionContext,
    matchId: string,
    status: DepositMatchRequestStatus,
    extra: {
      approver_id?: string;
      approver_role?: string;
      resolved_at?: Date;
      audit_log: DepositMatchAuditEntry[];
    },
  ): Promise<void>;
}
