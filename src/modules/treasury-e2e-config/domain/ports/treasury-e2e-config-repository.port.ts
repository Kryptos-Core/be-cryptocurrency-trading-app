import type {
  TreasuryE2EConfigRecord,
  TreasuryE2EConfigSummary,
  TreasuryE2EConfigUpsertPayload,
} from '../../contracts';

export interface TreasuryE2EConfigRepositoryPort {
  findAll(): Promise<TreasuryE2EConfigSummary[]>;
  findById(id: string | number): Promise<TreasuryE2EConfigRecord | null>;
  findActiveByEnvironment(environment: string): Promise<TreasuryE2EConfigRecord | null>;
  upsert(payload: TreasuryE2EConfigUpsertPayload): Promise<TreasuryE2EConfigRecord>;
  activate(
    configId: string,
    environment: string,
    userId: string,
  ): Promise<TreasuryE2EConfigRecord>;
  deactivate(configId: string, userId: string): Promise<TreasuryE2EConfigRecord>;
  archive(configId: string, userId: string): Promise<TreasuryE2EConfigRecord>;
}
