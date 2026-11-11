import type {
  MarketMakerConfigInput,
  MarketMakerConfigRecord,
} from '../../contracts';

export interface MarketMakerConfigRepositoryPort {
  findByUser(userId: string): Promise<MarketMakerConfigRecord[]>;
  findByUserPair(userId: string, pairId: string): Promise<MarketMakerConfigRecord | null>;
  save(entity: MarketMakerConfigInput): Promise<MarketMakerConfigRecord>;
  deleteByUserPair(userId: string, pairId: string): Promise<boolean>;
}
