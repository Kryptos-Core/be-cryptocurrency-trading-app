import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { CORE_DB, type CoreDb } from '@/db/db.provider';
import { marketMakerConfigs } from '@/db/schema/config';
import type {
  MarketMakerConfigInput,
  MarketMakerConfigRecord,
} from '../contracts';
import type { MarketMakerConfigRepositoryPort } from '../domain/ports';

type MarketMakerConfigRow = typeof marketMakerConfigs.$inferSelect;

@Injectable()
export class MarketMakerConfigRepository implements MarketMakerConfigRepositoryPort {
  constructor(@Inject(CORE_DB) private readonly db: CoreDb) {}

  async findByUser(userId: string): Promise<MarketMakerConfigRecord[]> {
    const rows = await this.db
      .select()
      .from(marketMakerConfigs)
      .where(eq(marketMakerConfigs.user_id, userId))
      .orderBy(desc(marketMakerConfigs.updated_at));
    return rows.map((row) => this.mapRowToRecord(row));
  }

  async findByUserPair(userId: string, pairId: string): Promise<MarketMakerConfigRecord | null> {
    const rows = await this.db
      .select()
      .from(marketMakerConfigs)
      .where(
        and(
          eq(marketMakerConfigs.user_id, userId),
          eq(marketMakerConfigs.pair_id, pairId),
        ),
      )
      .limit(1);
    return rows[0] ? this.mapRowToRecord(rows[0]) : null;
  }

  async save(input: MarketMakerConfigInput): Promise<MarketMakerConfigRecord> {
    if (!input.user_id || !input.pair_id) {
      throw new Error('user_id and pair_id are required to save a market maker config');
    }
    if (input.spread_bps === undefined || input.order_amount === undefined) {
      throw new Error('spread_bps and order_amount are required to save a market maker config');
    }

    const [existing] = await this.db
      .select({ config_id: marketMakerConfigs.config_id })
      .from(marketMakerConfigs)
      .where(
        and(
          eq(marketMakerConfigs.user_id, input.user_id),
          eq(marketMakerConfigs.pair_id, input.pair_id),
        ),
      )
      .limit(1);

    const values = {
      config_id: input.config_id ?? existing?.config_id ?? uuidv7(),
      user_id: input.user_id,
      pair_id: input.pair_id,
      spread_bps: input.spread_bps,
      spread_alert_threshold_bps: input.spread_alert_threshold_bps ?? 0,
      order_amount: input.order_amount,
      is_active: input.is_active ?? true,
      stop_loss_pct: input.stop_loss_pct ?? null,
      max_position_base: input.max_position_base ?? null,
      updated_at: new Date(),
    };

    if (existing) {
      const rows = await this.db
        .update(marketMakerConfigs)
        .set(values)
        .where(eq(marketMakerConfigs.config_id, existing.config_id))
        .returning();
      const row = rows[0];
      if (!row) throw new Error('Failed to update market maker config');
      return this.mapRowToRecord(row);
    }

    const rows = await this.db.insert(marketMakerConfigs).values(values).returning();
    const row = rows[0];
    if (!row) throw new Error('Failed to create market maker config');
    return this.mapRowToRecord(row);
  }

  async deleteByUserPair(userId: string, pairId: string): Promise<boolean> {
    const rows = await this.db
      .delete(marketMakerConfigs)
      .where(
        and(
          eq(marketMakerConfigs.user_id, userId),
          eq(marketMakerConfigs.pair_id, pairId),
        ),
      )
      .returning({ config_id: marketMakerConfigs.config_id });
    return rows.length > 0;
  }

  private mapRowToRecord(row: MarketMakerConfigRow): MarketMakerConfigRecord {
    return {
      config_id: row.config_id,
      user_id: row.user_id,
      pair_id: row.pair_id,
      spread_bps: row.spread_bps,
      spread_alert_threshold_bps: row.spread_alert_threshold_bps,
      order_amount: row.order_amount,
      is_active: row.is_active,
      stop_loss_pct: row.stop_loss_pct ?? null,
      max_position_base: row.max_position_base ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }
}
