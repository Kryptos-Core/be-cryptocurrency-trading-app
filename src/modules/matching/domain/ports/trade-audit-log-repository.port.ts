import type { TradeAuditLogInput } from '../../contracts';

/**
 * Port: Trade audit log repository abstraction.
 * Visitors depend on this interface; infrastructure provides the implementation.
 */
export interface TradeAuditLogRepositoryPort {
  save(record: TradeAuditLogInput): Promise<void>;
}
