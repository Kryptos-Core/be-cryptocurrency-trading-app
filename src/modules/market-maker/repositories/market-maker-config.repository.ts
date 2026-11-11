import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MarketMakerConfig } from '@/entities/market-maker-config.entity';
import type {
  MarketMakerConfigInput,
  MarketMakerConfigRecord,
} from '../contracts';
import type { MarketMakerConfigRepositoryPort } from '../domain/ports';

@Injectable()
export class MarketMakerConfigRepository implements MarketMakerConfigRepositoryPort {
  constructor(private readonly dataSource: DataSource) {}

  private get repository() {
    return this.dataSource.getRepository(MarketMakerConfig);
  }

  async findByUser(userId: string): Promise<MarketMakerConfigRecord[]> {
    const rows = await this.repository.find({
      where: { user_id: userId },
      order: { updated_at: 'DESC' },
    });
    return rows.map((row) => this.mapEntityToRecord(row));
  }

  async findByUserPair(userId: string, pairId: string): Promise<MarketMakerConfigRecord | null> {
    const row = await this.repository.findOne({
      where: { user_id: userId, pair_id: pairId },
    });
    return row ? this.mapEntityToRecord(row) : null;
  }

  async save(entity: MarketMakerConfigInput): Promise<MarketMakerConfigRecord> {
    const saved = await this.repository.save(entity as Partial<MarketMakerConfig>);
    return this.mapEntityToRecord(saved);
  }

  async deleteByUserPair(userId: string, pairId: string): Promise<boolean> {
    const result = await this.repository.delete({
      user_id: userId,
      pair_id: pairId,
    });
    return Number(result.affected ?? 0) > 0;
  }

  private mapEntityToRecord(entity: MarketMakerConfig): MarketMakerConfigRecord {
    return {
      config_id: entity.config_id,
      user_id: entity.user_id,
      pair_id: entity.pair_id,
      spread_bps: entity.spread_bps,
      spread_alert_threshold_bps: entity.spread_alert_threshold_bps,
      order_amount: entity.order_amount,
      is_active: entity.is_active,
      stop_loss_pct: entity.stop_loss_pct ?? null,
      max_position_base: entity.max_position_base ?? null,
      created_at: entity.created_at,
      updated_at: entity.updated_at,
    };
  }
}
