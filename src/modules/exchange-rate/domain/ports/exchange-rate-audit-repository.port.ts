import type {
  ExchangeRateAuditInput,
  ExchangeRateAuditRecord,
} from '../../contracts';

export interface ExchangeRateAuditRepositoryPort {
  save(audit: ExchangeRateAuditInput): Promise<ExchangeRateAuditRecord>;
  findLatest(limit: number): Promise<ExchangeRateAuditRecord[]>;
}
